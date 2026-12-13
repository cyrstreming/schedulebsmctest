"""
Бот открывает расписание нижней кнопкой и принимает отзыв из Mini App.

Кнопка «Оставить отзыв» вызывает Telegram.WebApp.sendData.
Telegram доставляет эти данные только если приложение открыто
reply-кнопкой клавиатуры, не кнопкой меню и не ссылкой t.me/.../app.

Перед запуском в PowerShell:

  $env:BOT_TOKEN = "токен от BotFather"
  $env:WEBAPP_URL = "https://имя.github.io/репозиторий/"
  python bot.py

Окно должно оставаться открытым. В чате нажмите /start, затем кнопку
«Расписание» над полем ввода.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request

TOKEN = os.environ.get("BOT_TOKEN", "").strip()
WEBAPP_URL = os.environ.get("WEBAPP_URL", "").strip()
API = f"https://api.telegram.org/bot{TOKEN}"


def call(method, payload):
    request = urllib.request.Request(
        f"{API}/{method}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = json.loads(response.read().decode("utf-8"))
    if not body.get("ok"):
        raise RuntimeError(body)
    return body["result"]


def keyboard():
    return {
        "keyboard": [[{"text": "Расписание", "web_app": {"url": WEBAPP_URL}}]],
        "resize_keyboard": True,
    }


def handle(update):
    message = update.get("message") or {}
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    if not chat_id:
        return

    data = message.get("web_app_data", {}).get("data")
    if data:
        try:
            payload = json.loads(data)
            text = str(payload.get("text", "")).strip()
        except json.JSONDecodeError:
            text = data.strip()
        if not text:
            text = "Пустой отзыв"
        call( "sendMessage", {
            "chat_id": chat_id,
            "text": f"Отзыв получен:\n\n{text}",
        })
        return

    if message.get("text", "").startswith("/start"):
        call("sendMessage", {
            "chat_id": chat_id,
            "text": "Нажмите «Расписание» на клавиатуре внизу. Кнопка меню этот отзыв не отправит.",
            "reply_markup": keyboard(),
        })


def main():
    if not TOKEN or not WEBAPP_URL.startswith("https://"):
        print("Нужны BOT_TOKEN и WEBAPP_URL, начинающийся с https://", file=sys.stderr)
        sys.exit(1)

    print("Бот запущен. Откройте чат и отправьте /start.")
    offset = 0
    while True:
        try:
            updates = call("getUpdates", {"timeout": 50, "offset": offset})
        except urllib.error.URLError as error:
            print(error)
            time.sleep(3)
            continue
        for update in updates:
            offset = update["update_id"] + 1
            try:
                handle(update)
            except Exception as error:
                print(error)


if __name__ == "__main__":
    main()
