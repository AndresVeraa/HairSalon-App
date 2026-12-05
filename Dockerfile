FROM node:20-alpine AS builder

WORKDIR /app

# Vite incrusta las variables VITE_* durante la compilación. Se reciben como
# build args para no copiar el archivo .env dentro de la imagen.
# Solo la clave anon (pública) es válida aquí; nunca una service_role.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_ENABLE_LOCAL_DEMO=false
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_ENABLE_LOCAL_DEMO=$VITE_ENABLE_LOCAL_DEMO

COPY package*.json ./
RUN npm ci
COPY . .
RUN if [ -z "$VITE_SUPABASE_URL" ] || [ -z "$VITE_SUPABASE_ANON_KEY" ]; then \
      if [ "$VITE_ENABLE_LOCAL_DEMO" != "true" ]; then \
        echo "ERROR: define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY como build args" >&2; exit 1; \
      fi; \
    fi \
    && npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
