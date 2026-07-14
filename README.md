# 🧠 Cognexa AI – Privacy-First Local LLM Assistant

A modern, **privacy-first AI assistant** that runs entirely on your local machine using **Ollama**. Cognexa AI provides a clean ChatGPT-inspired interface for interacting with Large Language Models (LLMs) without relying on cloud services, ensuring complete privacy and offline AI capabilities.

---

## 🌐 Live Demo

https://uzma272004.github.io/Cognexa-AI/

> **⚠️ Note**
>
> This project is hosted using **GitHub Pages** for demonstration purposes.
>
> Cognexa AI is a **local-first AI assistant** and requires **Ollama** to be installed and running on your machine (`http://localhost:11434`) with at least one downloaded model (e.g., `llama3.2` or `llava`).
>
> Without Ollama running locally, the application will display an **Offline** status, which is expected behavior.

---

## 📸 Screenshots

### Chat Interface

![Chat Interface](assets/images/screenshot-chat.png)

---

### Light Theme

![Light Theme](assets/images/screenshot-light-theme.png)

---

### Model Selection

![Model Selection](assets/images/screenshot-model-selector.png)

---

### Vision Support

![Vision Support](assets/images/screenshot-vision-llava.png)

---

### Voice Input

![Voice Input](assets/images/screenshot-voice-input.png)

---

### Microphone Permission

![Microphone Permission](assets/images/screenshot-mic-permission.png)

---

## ✨ Features

- 🔒 Privacy-first AI powered by Ollama
- 🤖 Multi-model support (Llama, Mistral, Gemma, DeepSeek, Llava)
- 💬 Persistent chat history
- 📂 Multiple chat sessions
- ⚙️ Custom system prompts & temperature
- 📝 Markdown rendering with syntax highlighting
- 📋 One-click code copy
- 🎙️ Voice input (Speech Recognition)
- 🔊 Text-to-Speech responses
- 🖼️ Vision support with Llava
- 📎 Text & code file attachments
- 🌙 Dark & Light themes
- 📤 Export chats & JSON backups
- 📡 Live Ollama connection status

---

## 🛠️ Tech Stack

- HTML5
- CSS3
- Vanilla JavaScript (ES6)
- Ollama
- REST API
- Marked.js
- Highlight.js
- Web Speech API
- Local Storage

---

## 🏗️ Project Architecture

![Architecture](docs/architecture.png)

### Data Flow

```
Browser UI
     │
     ▼
JavaScript
     │
     ▼
Ollama REST API
(localhost:11434)
     │
     ▼
Local LLM
(Llama / Llava / Mistral / Gemma)
     │
     ▼
Streaming Response
     │
     ▼
Rendered Chat + Local Storage
```

---

## ⚡ Installation

### 1. Install Ollama

Download Ollama from:

https://ollama.com/download

---

### 2. Pull a Model

```bash
ollama pull llama3.2
```

Optional models:

```bash
ollama pull llava
ollama pull mistral
ollama pull gemma3
ollama pull deepseek-r1
```

---

### 3. Start Ollama

```bash
ollama serve
```

If you receive:

```
Only one usage of each socket address...
```

Ollama is already running.

---

### 4. Clone Repository

```bash
git clone https://github.com/Uzma272004/Cognexa-AI.git
```

```bash
cd Cognexa-AI
```

---

### 5. Run the Project

Simply open:

```
index.html
```

or use **VS Code Live Server**.

---

## 🖼️ Vision Support

For image analysis, install a vision-capable model.

```bash
ollama pull llava
```

Select **llava** from the model dropdown before uploading an image.

Supported formats:

- PNG
- JPG
- JPEG
- GIF
- WebP

Images are automatically converted to PNG in the browser before being sent to Ollama for improved compatibility.

---

## 📂 Supported File Types

- TXT
- Markdown
- CSV
- JSON
- Python
- JavaScript
- HTML
- CSS
- LOG

---

## 📁 Folder Structure

```
Cognexa-AI
│
├── index.html
├── README.md
├── LICENSE
├── .gitignore
│
├── assets
│   ├── css
│   │   └── style.css
│   ├── js
│   │   └── app.js
│   ├── images
│   │   ├── logo.png
│   │   ├── screenshot-chat.png
│   │   ├── screenshot-light-theme.png
│   │   ├── screenshot-model-selector.png
│   │   ├── screenshot-vision-llava.png
│   │   ├── screenshot-voice-input.png
│   │   └── screenshot-mic-permission.png
│   └── icons
│
└── docs
    └── architecture.png
```

---

## 🚀 Future Enhancements

- Chat with PDF documents (RAG)
- Drag-and-drop document analysis
- AI Agents
- Prompt Library
- Semantic Search
- Token Usage Analytics
- Voice Conversations
- Multi-language Support

---

## 💡 Why Cognexa AI?

Unlike cloud-based AI assistants, Cognexa AI keeps every conversation on your own machine. It combines modern Large Language Models with complete privacy, offline accessibility, and a lightweight browser-based interface, making it ideal for developers, students, researchers, and privacy-conscious users.

---

## 📜 License

This project is licensed under the MIT License.

See the [LICENSE](LICENSE) file for details.

---

## 👩‍💻 Author

**Uzma Mulla**

Artificial Intelligence & Data Science Engineer

⭐ If you found this project useful, consider starring the repository.