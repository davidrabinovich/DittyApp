# TypeBeat Backend

Express API that turns text into an MP3 using the `gtts` package.

## Usage

```bash
npm install
npm start
```

POST to `http://localhost:3000/api/speak` with a JSON body containing `{ "text": "Hello" }`.
