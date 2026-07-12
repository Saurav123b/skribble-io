FROM node:20-alpine

WORKDIR /usr/src/app

# Install production dependencies first for smaller image
COPY package*.json ./
RUN npm ci --only=production || npm install --production

# Copy app sources
COPY . .

ENV NODE_ENV=production

EXPOSE 3000

CMD ["node", "server.js"]
