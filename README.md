# DoseAnchor

> Track your daily medicine intake.

[![Live Demo](https://img.shields.io/badge/Live_Demo-doseanchor--1.ai.studio-blueviolet?style=for-the-badge)](https://doseanchor-1.ai.studio/) ![Built with AI Studio](https://img.shields.io/badge/Generated_from-google--gemini%2Faistudio-4285F4?style=for-the-badge&logo=google) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white) ![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)

**DoseAnchor** is a daily medication tracking web application generated with Google AI Studio and backed by Firebase Firestore. It is designed to help users reliably log and stay on top of their daily medicine intake.

---

## 🛠️ Tech Stack

* **Frontend / Build:** TypeScript, Vite (`vite.config.ts`, `tsconfig.json`)
* **Backend / Database:** Firebase & Cloud Firestore (`firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`)
* **Package Manager:** [Bun](https://bun.sh/) (`bun.lock`) — also compatible with `npm`
* **Linting:** ESLint (`eslint.config.js`)
* **Generated with:** `google-gemini/aistudio`

---

## 📁 Project Structure

```text
doseanchor/
├── public/assets/aistudio/     # Static assets
├── src/                        # Application source code
├── .env.example                # Environment variable template
├── .gitignore                  # Git ignore rules
├── bun.lock                    # Bun lockfile
├── eslint.config.js            # ESLint configuration
├── firebase-applet-config.json # Firebase applet configuration
├── firebase-blueprint.json     # Firebase schema / blueprint
├── firestore.rules             # Firestore security rules
├── index.html                  # App entry HTML
├── metadata.json               # App metadata
├── package.json                # Project dependencies & scripts
├── security_spec.md            # Security specification
├── tsconfig.json               # TypeScript configuration
└── vite.config.ts              # Vite configuration
```

---

## 🚀 Getting Started

### Prerequisites

* [Bun](https://bun.sh/) (recommended, matching `bun.lock`) or [Node.js](https://nodejs.org/) (v18+)
* A Firebase project configured for Cloud Firestore (see `firebase-blueprint.json` and `firestore.rules`)

### Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/Bharath290207/doseanchor.git
   cd doseanchor
   ```

2. **Install dependencies** Using Bun:

   ```bash
   bun install
   ```

   *(Or using npm: `npm install`)*

3. **Configure environment variables** Copy the example environment file and fill in your credentials:

   ```bash
   cp .env.example .env
   ```

4. **Start the development server**

   ```bash
   bun run dev
   ```

   *(Or `npm run dev`)*

5. **Build for production**

   ```bash
   bun run build
   ```

---

## 🔐 Security

Database access rules and security guidelines are documented in:

* [`firestore.rules`](./firestore.rules) — Cloud Firestore access control rules
* [`security_spec.md`](./security_spec.md) — Application security specification

---

## 👤 Author

**SAI BHARATH B** ([@Bharath290207](https://github.com/Bharath290207))

* Repository: [github.com/Bharath290207/doseanchor](https://github.com/Bharath290207/doseanchor)
* Live App: [doseanchor-1.ai.studio](https://doseanchor-1.ai.studio/)
