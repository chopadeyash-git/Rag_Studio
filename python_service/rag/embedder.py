"""
Embedder - Generates vector embeddings using sentence-transformers
"""

import logging
import numpy as np
from typing import List

from .config import config

logger = logging.getLogger(__name__)


class Embedder:
    def __init__(self, model_name: str = None):
        model_name = model_name or config.EMBEDDING_MODEL
        self.model_name = model_name
        self._model = None
        logger.info(f"Embedder initialized with model: {model_name}")

    @property
    def model(self):
        if self._model is None:
            logger.info(f"Loading sentence-transformer model: {self.model_name}")
            from sentence_transformers import SentenceTransformer
            self._model = SentenceTransformer(self.model_name)
            logger.info("Model loaded successfully")
        return self._model

    @property
    def dimension(self) -> int:
        return self.model.get_sentence_embedding_dimension()

    def encode(self, texts: List[str], batch_size: int = 32) -> np.ndarray:
        """
        Encode a list of texts into embeddings.
        Returns numpy array of shape (n_texts, embedding_dim)
        """
        if not texts:
            return np.array([])

        # Clean texts
        cleaned = [t.strip() if t else "" for t in texts]
        cleaned = [t if t else "empty" for t in cleaned]

        logger.info(f"Encoding {len(cleaned)} texts")
        embeddings = self.model.encode(
            cleaned,
            batch_size=batch_size,
            show_progress_bar=len(cleaned) > 50,
            convert_to_numpy=True,
            normalize_embeddings=True,
        )
        return embeddings
