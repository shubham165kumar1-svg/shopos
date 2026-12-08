# SHOPOS Production Docker Container
FROM node:24-alpine AS runner

WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV PORT=3000
ENV TZ=Asia/Kolkata

# Copy application files
COPY package.json ./
COPY backend/ ./backend/
COPY frontend/ ./frontend/

# Create persistent data directory
RUN mkdir -p /app/backend/data && chown -R node:node /app

USER node

# Expose HTTP port
EXPOSE 3000

# Healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/v1/auth/login || exit 1

# Launch application
CMD ["node", "backend/src/server.js"]
