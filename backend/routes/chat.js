const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { validateChat } = require('../middleware/validation');
const {
  chat,
  chatStream,
  getConversations,
  getConversation,
  deleteConversation,
  getStats,
} = require('../controllers/chatController');

router.use(protect);

router.post('/', validateChat, chat);
router.post('/stream', validateChat, chatStream);
router.get('/conversations', getConversations);
router.get('/stats', getStats);
router.get('/conversations/:id', getConversation);
router.delete('/conversations/:id', deleteConversation);

module.exports = router;