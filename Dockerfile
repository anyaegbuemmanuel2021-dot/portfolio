FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-fund && npm audit --omit=dev --audit-level=low
COPY . .
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production
USER node
EXPOSE 10000
CMD ["npm", "start"]
