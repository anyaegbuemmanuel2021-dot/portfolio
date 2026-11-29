FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-fund; else npm install --omit=dev --no-fund; fi && npm audit --omit=dev --audit-level=low
COPY . .
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production
USER node
EXPOSE 10000
CMD ["npm", "start"]
