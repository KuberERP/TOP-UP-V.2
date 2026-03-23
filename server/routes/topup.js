const express = require('express');
const { protect } = require('../auth');
const { verifyPlayer, MLBB_PACKAGES, GENSHIN_PACKAGES } = require('../gameApi');
const { SavedGameId } = require('../models');
const router = express.Router();

router.get('/packages/:game', (req, res) => {
  const p = req.params.game==='mlbb' ? MLBB_PACKAGES : req.params.game==='genshin' ? GENSHIN_PACKAGES : null;
  if (!p) return res.status(400).json({ success:false, message:'Unknown game.' });
  res.json({ success:true, packages:p });
});
router.post('/verify-player', protect, async (req, res) => {
  try {
    const { game, playerId, zoneId } = req.body;
    if (!game||!playerId) return res.status(400).json({ success:false, message:'game and playerId required.' });
    res.json(await verifyPlayer(game, playerId, zoneId));
  } catch (err) { res.status(400).json({ success:false, message:err.message }); }
});
router.get('/saved-ids', protect, async (req, res) => {
  res.json({ success:true, savedGameIds: await SavedGameId.findAll({ where:{ userId:req.user.id }, order:[['createdAt','DESC']] }) });
});
router.post('/save-game-id', protect, async (req, res) => {
  try {
    const { game, playerId, zoneId, playerName, label } = req.body;
    if (await SavedGameId.findOne({ where:{ userId:req.user.id, game, playerId } })) return res.status(409).json({ success:false, message:'Already saved.' });
    res.json({ success:true, saved: await SavedGameId.create({ userId:req.user.id, game, playerId, zoneId, playerName, label }) });
  } catch (err) { res.status(500).json({ success:false, message:'Failed to save.' }); }
});
router.delete('/saved-id/:id', protect, async (req, res) => {
  await SavedGameId.destroy({ where:{ id:req.params.id, userId:req.user.id } });
  res.json({ success:true });
});

module.exports = router;
