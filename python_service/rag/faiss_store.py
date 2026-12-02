"""
FAISS Vector Store - Manages document embeddings and similarity search
Each document gets its own FAISS index saved to disk
"""

import os
import json
import logging
import numpy as np
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)


class FAISSStore:
    def __init__(self, index_dir: str = "./vector_store"):
        self.index_dir = index_dir
        os.makedirs(index_dir, exist_ok=True)
        self._indices = {}  # Cache: doc_id -> (index, chunks)
        logger.info(f"FAISSStore initialized at: {index_dir}")

    def _index_path(self, doc_id: str) -> str:
        return os.path.join(self.index_dir, f"{doc_id}.index")

    def _meta_path(self, doc_id: str) -> str:
        return os.path.join(self.index_dir, f"{doc_id}.meta.json")

    def add_document(self, doc_id: str, chunks: List[Dict], embeddings: np.ndarray) -> None:
        """Build and save FAISS index for a document"""
        import faiss

        if len(chunks) == 0 or embeddings.shape[0] == 0:
            logger.warning(f"No chunks/embeddings for {doc_id}")
            return

        dim = embeddings.shape[1]
        embeddings = embeddings.astype(np.float32)

        # Use flat L2 index (exact search, good for moderate document counts)
        index = faiss.IndexFlatIP(dim)  # Inner product for normalized embeddings = cosine similarity
        index.add(embeddings)

        # Save index
        faiss.write_index(index, self._index_path(doc_id))

        # Save chunk metadata
        with open(self._meta_path(doc_id), "w") as f:
            json.dump(chunks, f)

        # Cache
        self._indices[doc_id] = (index, chunks)
        logger.info(f"Saved FAISS index for {doc_id}: {len(chunks)} chunks, dim={dim}")

    def load_document(self, doc_id: str) -> Optional[tuple]:
        """Load FAISS index from disk"""
        if doc_id in self._indices:
            return self._indices[doc_id]

        index_path = self._index_path(doc_id)
        meta_path = self._meta_path(doc_id)

        if not os.path.exists(index_path) or not os.path.exists(meta_path):
            logger.warning(f"No FAISS index found for {doc_id}")
            return None

        try:
            import faiss
            index = faiss.read_index(index_path)
            with open(meta_path, "r") as f:
                chunks = json.load(f)
            self._indices[doc_id] = (index, chunks)
            return (index, chunks)
        except Exception as e:
            logger.error(f"Failed to load index for {doc_id}: {e}")
            return None

    def search(
        self,
        query_embedding: np.ndarray,
        doc_ids: List[str],
        top_k: int = 5,
    ) -> List[Dict[str, Any]]:
        """Search across multiple document indices"""
        import faiss

        all_results = []
        query = query_embedding.astype(np.float32).reshape(1, -1)

        for doc_id in doc_ids:
            loaded = self.load_document(doc_id)
            if loaded is None:
                continue

            index, chunks = loaded
            k = min(top_k, index.ntotal)
            if k == 0:
                continue

            scores, indices = index.search(query, k)

            for score, idx in zip(scores[0], indices[0]):
                if idx < 0 or idx >= len(chunks):
                    continue
                chunk = chunks[idx]
                all_results.append({
                    "documentId": doc_id,
                    "documentName": chunk.get("documentName", "Unknown"),
                    "chunkId": chunk.get("chunkId", ""),
                    "content": chunk.get("content", ""),
                    "pageNumber": chunk.get("pageNumber", 1),
                    "chunkIndex": chunk.get("chunkIndex", idx),
                    "score": float(score),
                })

        # Sort by score descending, return top_k
        all_results.sort(key=lambda x: x["score"], reverse=True)
        return all_results[:top_k]

    def remove_document(self, doc_id: str) -> None:
        """Delete FAISS index for a document"""
        # Remove from cache
        self._indices.pop(doc_id, None)

        # Remove files
        for path in [self._index_path(doc_id), self._meta_path(doc_id)]:
            if os.path.exists(path):
                os.remove(path)
                logger.info(f"Deleted: {path}")
