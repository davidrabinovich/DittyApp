const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { GTTS } = require('gtts');

const app = express();
app.use(cors());
app.use(express.json());

app.post('/api/speak', (req, res) => {
  const text = req.body.text || '';
  if (!text) return res.status(400).json({ error: 'No text' });
  const gtts = new GTTS(text);
  const file = path.join(__dirname, `tmp_${Date.now()}.mp3`);
  gtts.save(file, err => {
    if (err) return res.status(500).json({ error: 'TTS failed' });
    res.sendFile(file, err2 => {
      fs.unlink(file, () => {});
      if (err2) console.error(err2);
    });
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Backend running on ${PORT}`));
