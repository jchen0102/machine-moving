import os
import json
import urllib.request
import urllib.error
from dotenv import load_dotenv


def main() -> None:
    load_dotenv()
    base = os.getenv("OPENAI_API_BASE", "").rstrip("/")
    key = os.getenv("OPENAI_API_KEY", "")
    model = os.getenv("OPENAI_MODEL", "GLM-5")

    if not base or not key:
        print("❌ 缺少环境变量：OPENAI_API_BASE 或 OPENAI_API_KEY")
        return

    url = f"{base}/chat/completions"
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "你好，请回复：网关连通成功"}],
        "temperature": 0.2,
        "max_tokens": 128,
    }
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }

    print(f"--- 正在请求: {url} ---")
    try:
        req = urllib.request.Request(
            url=url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            status = resp.getcode()
            body = resp.read().decode("utf-8")

        print(f"HTTP 状态码: {status}")
        if status != 200:
            print("❌ 调用失败")
            print(body)
            return

        data = json.loads(body)
        content = data["choices"][0]["message"]["content"]
        print("✅ 调用成功")
        print("模型回复:", content)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        print(f"❌ HTTP 错误: {e.code}")
        print(body)
    except urllib.error.URLError as e:
        print("❌ 网络错误:", str(e.reason))
    except Exception as e:
        print("❌ 请求异常:", str(e))


if __name__ == "__main__":
    main()
