"""LLM-клиент: любой OpenAI-совместимый эндпоинт.

Бесплатные варианты, которые работают с этим модулем:
  * Ollama           -> LLM_BASE_URL=http://localhost:11434/v1  LLM_MODEL=llama3.1
  * LM Studio        -> LLM_BASE_URL=http://localhost:1234/v1    LLM_MODEL=<model>
  * Groq/OpenRouter/OpenAI и любые шлюзы — тот же интерфейс.

Если LLM_BASE_URL не задан, chat() возвращает None, и вызывающий код
использует офлайн-эвристики. Приложение никогда не падает без ключа.
"""

from __future__ import annotations

import httpx

from .config import settings


class LLM:
    @property
    def online(self) -> bool:
        return settings.llm_online

    def chat(
        self,
        messages: list[dict],
        temperature: float = 0.6,
        max_tokens: int = 1200,
        timeout: float = 90.0,
    ) -> str | None:
        if not self.online:
            return None
        url = settings.llm_base_url.rstrip("/") + "/chat/completions"
        headers = {"Content-Type": "application/json"}
        if settings.llm_api_key:
            headers["Authorization"] = f"Bearer {settings.llm_api_key}"
        payload = {
            "model": settings.llm_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        try:
            with httpx.Client(timeout=timeout) as client:
                r = client.post(url, json=payload, headers=headers)
                r.raise_for_status()
                data = r.json()
                return data["choices"][0]["message"]["content"].strip()
        except Exception:  # noqa: BLE001 - офлайн-деградация важнее деталей
            return None

    def json_chat(self, messages: list[dict], **kw) -> dict | None:
        """Просит модель вернуть JSON. Терпит ```json обёртки."""
        import json
        import re

        text = self.chat(messages, **kw)
        if not text:
            return None
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if not m:
            return None
        try:
            return json.loads(m.group(0))
        except json.JSONDecodeError:
            return None


llm = LLM()
