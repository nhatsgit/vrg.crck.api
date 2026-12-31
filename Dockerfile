FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV TZ=Asia/Ho_Chi_Minh NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "server.js"]
