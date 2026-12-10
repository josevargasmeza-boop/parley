"""
Captures the README screenshots from a running deployment using the demo account.

    pip install playwright && python -m playwright install chromium
    npm run screenshots -- https://your-app.vercel.app

Writes PNGs to docs/screenshots/.
"""
import asyncio
import pathlib
import sys

from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "screenshots"
DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "parley-demo-2026"


async def login(page):
    await page.goto(f"{BASE}/login")
    await page.fill("#email", DEMO_EMAIL)
    await page.fill("#password", DEMO_PASSWORD)
    await page.click("button[type=submit]")
    await page.wait_for_url("**/chats", timeout=20_000)
    await page.wait_for_timeout(1500)


async def open_first_chat(page):
    await page.click("a[href^='/chats/']")
    await page.wait_for_selector("[data-testid=message]", timeout=20_000)
    await page.wait_for_timeout(800)


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        desktop = await browser.new_context(viewport={"width": 1366, "height": 820}, color_scheme="light", device_scale_factor=2)
        page = await desktop.new_page()
        await page.goto(f"{BASE}/login")
        await page.screenshot(path=OUT / "login.png")
        await login(page)
        await open_first_chat(page)
        await page.screenshot(path=OUT / "chat-desktop.png")
        await page.click("text=Go offline")
        await page.fill("textarea[aria-label=Message]", "This one waits in the offline queue")
        await page.keyboard.press("Enter")
        await page.wait_for_timeout(600)
        await page.screenshot(path=OUT / "offline.png")
        await page.click("text=Offline (demo)")
        await page.goto(f"{BASE}/explore")
        await page.wait_for_timeout(1500)
        await page.screenshot(path=OUT / "explore.png")
        await desktop.close()

        admin = await browser.new_context(viewport={"width": 1366, "height": 900}, color_scheme="light", device_scale_factor=2)
        page = await admin.new_page()
        await page.goto(f"{BASE}/login")
        await page.fill("#email", "admin@example.com")
        await page.fill("#password", DEMO_PASSWORD)
        await page.click("button[type=submit]")
        await page.wait_for_url("**/chats")
        await page.goto(f"{BASE}/admin")
        await page.wait_for_timeout(2000)
        await page.screenshot(path=OUT / "admin.png")
        await admin.close()

        mobile = await browser.new_context(viewport={"width": 390, "height": 844}, color_scheme="dark", device_scale_factor=3, is_mobile=True)
        page = await mobile.new_page()
        await login(page)
        await page.screenshot(path=OUT / "mobile-list.png")
        await open_first_chat(page)
        await page.screenshot(path=OUT / "mobile-chat.png")
        await mobile.close()

        await browser.close()
    print(f"Saved screenshots to {OUT}")


asyncio.run(main())
