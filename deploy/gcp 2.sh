#!/usr/bin/env bash
# Pubblica Unfold su Cloud Run: prima il worker (Python + Chromium), poi la webapp.
# Uso: ./deploy/gcp.sh
# Richiede un account gcloud e un progetto (gcloud config set project ID).
# La chiave API si legge da ANTHROPIC_API_KEY oppure da worker/.env, e finisce in Secret Manager.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

GCLOUD="${GCLOUD:-gcloud}"
if ! command -v "$GCLOUD" >/dev/null 2>&1; then
  if [[ -x "$HOME/google-cloud-sdk/google-cloud-sdk/bin/gcloud" ]]; then
    GCLOUD="$HOME/google-cloud-sdk/google-cloud-sdk/bin/gcloud"
  else
    echo "gcloud non è installato." >&2
    exit 1
  fi
fi

REGION="${REGION:-europe-west8}"
PROJECT="$("$GCLOUD" config get-value project 2>/dev/null || true)"
if [[ -z "$PROJECT" || "$PROJECT" == "(unset)" ]]; then
  echo "Nessun progetto attivo. Esegui: gcloud config set project ID_PROGETTO" >&2
  exit 1
fi

echo "Progetto: $PROJECT  Regione: $REGION"

"$GCLOUD" services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  --project "$PROJECT"

# Account e dashboard su Firestore, file dei job su un bucket dedicato: sopravvivono ai deploy.
if ! "$GCLOUD" firestore databases describe --database "(default)" --project "$PROJECT" >/dev/null 2>&1; then
  "$GCLOUD" firestore databases create --location "$REGION" --type firestore-native --project "$PROJECT"
fi
DATA_BUCKET="${PROJECT}-data"
if ! "$GCLOUD" storage buckets describe "gs://${DATA_BUCKET}" --project "$PROJECT" >/dev/null 2>&1; then
  "$GCLOUD" storage buckets create "gs://${DATA_BUCKET}" --location "$REGION" --uniform-bucket-level-access \
    --public-access-prevention --project "$PROJECT"
fi
LIFECYCLE="$(mktemp)"
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":2,"matchesPrefix":["uploads/"]}}]}' > "$LIFECYCLE"
"$GCLOUD" storage buckets update "gs://${DATA_BUCKET}" --lifecycle-file "$LIFECYCLE" --project "$PROJECT" >/dev/null
rm -f "$LIFECYCLE"

if ! "$GCLOUD" artifacts repositories describe unfold --location "$REGION" --project "$PROJECT" >/dev/null 2>&1; then
  "$GCLOUD" artifacts repositories create unfold \
    --repository-format docker \
    --location "$REGION" \
    --project "$PROJECT" \
    --description "Immagini Unfold"
fi

read_api_key() {
  if [[ -n "${ANTHROPIC_API_KEY:-}" ]]; then
    printf '%s' "$ANTHROPIC_API_KEY"
    return
  fi
  if [[ -f worker/.env ]]; then
    python3 - <<'PY'
import pathlib, re
text = pathlib.Path("worker/.env").read_text()
m = re.search(r"^ANTHROPIC_API_KEY=(.*)$", text, re.M)
print((m.group(1).strip().strip('"').strip("'")) if m else "", end="")
PY
    return
  fi
  printf ''
}

if ! "$GCLOUD" secrets describe anthropic-api-key --project "$PROJECT" >/dev/null 2>&1; then
  KEY="$(read_api_key)"
  if [[ -z "$KEY" ]]; then
    echo "Manca la chiave Anthropic. Mettila in worker/.env (ANTHROPIC_API_KEY=...) oppure esportala, poi rilancia." >&2
    exit 1
  fi
  printf '%s' "$KEY" | "$GCLOUD" secrets create anthropic-api-key --data-file=- --project "$PROJECT" --replication-policy automatic
  unset KEY
fi

if ! "$GCLOUD" secrets describe unfold-secret --project "$PROJECT" >/dev/null 2>&1; then
  openssl rand -hex 32 | "$GCLOUD" secrets create unfold-secret --data-file=- --project "$PROJECT" --replication-policy automatic
fi

PROJECT_NUMBER="$("$GCLOUD" projects describe "$PROJECT" --format='value(projectNumber)')"
COMPUTE_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
CLOUDBUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
# Sui progetti nuovi questo account non esiste finché non lo si crea. Senza, Cloud Build risponde 403.
TOKEN="$("$GCLOUD" auth print-access-token)"
curl -sS -X POST -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" \
  "https://serviceusage.googleapis.com/v1beta1/projects/${PROJECT}/services/cloudbuild.googleapis.com:generateServiceIdentity" >/dev/null
unset TOKEN
for SA in "$COMPUTE_SA" "$CLOUDBUILD_SA"; do
  ready=0
  for _ in 1 2 3 4 5 6; do
    if "$GCLOUD" iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 5
  done
  if [[ "$ready" != 1 ]]; then
    echo "Account $SA non presente, salto i permessi."
    continue
  fi
  if [[ "$SA" == "$COMPUTE_SA" ]]; then
    for ROLE in roles/logging.logWriter roles/storage.objectAdmin roles/datastore.user; do
      "$GCLOUD" projects add-iam-policy-binding "$PROJECT" \
        --member "serviceAccount:${SA}" \
        --role "$ROLE" \
        --quiet >/dev/null
    done
    "$GCLOUD" iam service-accounts add-iam-policy-binding "$SA" \
      --project "$PROJECT" \
      --member "serviceAccount:service-${PROJECT_NUMBER}@gcp-sa-cloudbuild.iam.gserviceaccount.com" \
      --role roles/iam.serviceAccountUser \
      --quiet >/dev/null
  fi
  for SECRET in anthropic-api-key unfold-secret; do
    "$GCLOUD" secrets add-iam-policy-binding "$SECRET" \
      --project "$PROJECT" \
      --member "serviceAccount:${SA}" \
      --role roles/secretmanager.secretAccessor \
      --quiet >/dev/null
  done
  "$GCLOUD" artifacts repositories add-iam-policy-binding unfold \
    --location "$REGION" \
    --project "$PROJECT" \
    --member "serviceAccount:${SA}" \
    --role roles/artifactregistry.writer \
    --quiet >/dev/null
done

STAMP="$(date +%Y%m%d%H%M%S)"
IMAGE_BASE="${REGION}-docker.pkg.dev/${PROJECT}/unfold"
WORKER_IMAGE="${IMAGE_BASE}/worker:${STAMP}"
WEB_IMAGE="${IMAGE_BASE}/web:${STAMP}"

BUILD_SA="projects/${PROJECT}/serviceAccounts/${COMPUTE_SA}"
echo "Build del worker…"
"$GCLOUD" builds submit . \
  --project "$PROJECT" \
  --service-account "$BUILD_SA" \
  --config deploy/cloudbuild.worker.yaml \
  --substitutions "_IMAGE=${WORKER_IMAGE}"

echo "Deploy del worker…"
"$GCLOUD" run deploy unfold-worker \
  --project "$PROJECT" \
  --image "$WORKER_IMAGE" \
  --region "$REGION" \
  --memory 4Gi \
  --cpu 2 \
  --timeout 3600 \
  --no-cpu-throttling \
  --cpu-boost \
  --min-instances 1 \
  --max-instances 1 \
  --concurrency 10 \
  --execution-environment gen2 \
  --add-volume "name=data,type=cloud-storage,bucket=${DATA_BUCKET},mount-options=metadata-cache-ttl-secs=0;implicit-dirs" \
  --add-volume-mount "volume=data,mount-path=/data" \
  --allow-unauthenticated \
  --set-secrets "ANTHROPIC_API_KEY=anthropic-api-key:latest,UNFOLD_SECRET=unfold-secret:latest" \
  --set-env-vars "UNFOLD_SECURE_COOKIES=1,UNFOLD_MODEL=claude-opus-5-5,UNFOLD_BUCKET=${PROJECT}-uploads,UNFOLD_DATA=/data/jobs,UNFOLD_FIRESTORE=1"

WORKER_URL="$("$GCLOUD" run services describe unfold-worker --project "$PROJECT" --region "$REGION" --format='value(status.url)')"
echo "Worker: $WORKER_URL"

echo "Build della webapp…"
"$GCLOUD" builds submit . \
  --project "$PROJECT" \
  --service-account "$BUILD_SA" \
  --config deploy/cloudbuild.web.yaml \
  --substitutions "_IMAGE=${WEB_IMAGE},_WORKER_URL=${WORKER_URL}"

echo "Deploy della webapp…"
"$GCLOUD" run deploy unfold-web \
  --project "$PROJECT" \
  --image "$WEB_IMAGE" \
  --region "$REGION" \
  --memory 1Gi \
  --cpu 1 \
  --timeout 300 \
  --cpu-boost \
  --allow-unauthenticated \
  --set-env-vars "WORKER_INTERNAL_URL=${WORKER_URL}"

WEB_URL="$("$GCLOUD" run services describe unfold-web --project "$PROJECT" --region "$REGION" --format='value(status.url)')"
"$GCLOUD" run services update unfold-worker \
  --project "$PROJECT" \
  --region "$REGION" \
  --update-env-vars "UNFOLD_CORS=${WEB_URL}"

echo
echo "Webapp:  $WEB_URL"
echo "Worker:  $WORKER_URL"
