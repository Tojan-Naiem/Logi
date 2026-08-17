FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache nginx
#copy package.json and package-lock.json
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build
EXPOSE 8080
CMD ["npm","start"]
