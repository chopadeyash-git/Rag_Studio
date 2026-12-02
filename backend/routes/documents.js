const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const upload = require('../config/multer');
const {
  uploadDocuments,
  getDocuments,
  getDocument,
  deleteDocument,
  getDocumentStatus,
} = require('../controllers/documentController');

router.use(protect);

router.post('/upload', upload.array('files', 10), uploadDocuments);
router.get('/', getDocuments);
router.get('/:id', getDocument);
router.get('/:id/status', getDocumentStatus);
router.delete('/:id', deleteDocument);

module.exports = router;
