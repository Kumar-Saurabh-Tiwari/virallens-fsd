FROM node:24-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/package.json
COPY backend/package.json ./backend/package.json
RUN npm ci
RUN npm install --workspace @doculens/frontend --include=optional lightningcss-linux-x64-gnu@1.32.0 @tailwindcss/oxide-linux-x64-gnu@4.3.3

FROM dependencies AS frontend
COPY frontend ./frontend
RUN npm run build --workspace @doculens/frontend
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace", "@doculens/frontend"]

FROM dependencies AS backend
COPY backend ./backend
RUN npm run build --workspace @doculens/backend
EXPOSE 4000
CMD ["npm", "run", "start", "--workspace", "@doculens/backend"]
