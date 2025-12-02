const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const app = express();
const port = 4000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Initial Arduino states
let foulConnected = false;
let measurementConnected = false;

// Arduino simulation endpoints
app.post('/arduino/foul', (req, res) => {
    foulConnected = req.body.connected;
    res.send({ status: 'OK', foulConnected });
});

app.post('/arduino/measurement', (req, res) => {
    measurementConnected = req.body.connected;
    res.send({ status: 'OK', measurementConnected });
});

// Check current Arduino status
app.get('/status', (req, res) => {
    res.send({ foulConnected, measurementConnected });
});

app.listen(port, () => {
    console.log(`Aurora scoreboard running at http://localhost:${port}`);
});

app.post('/reset', (req, res) => {
    const { type } = req.body;
    if (type === 'foul') foulConnected = true;
    if (type === 'measurement') measurementConnected = true;
    res.send({ foulConnected, measurementConnected });
  });  

  const mongoose = require('mongoose');

  // Connect to MongoDB
  mongoose.connect('mongodb://127.0.0.1:27017/longjump', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
  
  const foulSchema = new mongoose.Schema({
    athlete_id: String,
    foul_status: String,
    images: [String],
    timestamp: String,
  });
  
  const Foul = mongoose.model('Foul', foulSchema);
  
  // New route to fetch foul images per athlete
  app.get('/fouls/images', async (req, res) => {
    try {
      const fouls = await Foul.find({});
      const imageGroups = fouls.map(foul => foul.images || []);
      res.json({ imageGroups });
    } catch (error) {
      console.error('Error fetching images:', error);
      res.status(500).send('Failed to fetch images');
    }
  });
  