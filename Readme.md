# 🗑️ Vercel Bulk Project Deleter

A powerful Chrome Extension designed to automate the tedious process of deleting multiple Vercel projects. Save your time, secure your account, and avoid unexpected bills.

---

## 🛡️ Why use this?

Vercel is great, but leaving old, unused, or vulnerable projects active is a security risk. Every other day, new vulnerabilities or exploits are discovered. 

**Don't wait for someone to exploit your old projects and leave you with a bill for hundreds of thousands of dollars.** 

Clean up your dashboard, delete vulnerable projects, and sleep better at night.

---

## ✨ Features

- **🚀 Two Execution Modes**:
  - **Step-by-Step**: Manually trigger each action (navigation, dialog, typing, confirmation) for maximum control.
  - **Fully Automated**: Sit back and watch as the extension clears your project list automatically.
- **📊 Real-time Progress**: Track exactly which projects are being processed, skipped, or failed.
- **📝 Detailed Logs**: Comprehensive activity log for every action taken.
- **⚡ Built for Speed**: Optimized to handle Vercel's UI hydration and dynamic elements.

---

## 📥 Installation

1. **Download the repository**:
   - Clone via git:  (`git clone https://github.com/yourusername/vercel-delete-projects.git`)
   - Or [Download as ZIP](https://github.com/yourusername/vercel-delete-projects/archive/refs/heads/main.zip) and extract it.
2. **Install in Chrome**:
   - Open Chrome and navigate to `chrome://extensions/`.
   - Enable **Developer mode** (toggle in the top-right corner).
   - Click **Load unpacked**.
   - Select the folder containing the extension files.

---

## 🛠️ How to Use

1. **Prepare your Project List**:
   - Go to your [Vercel Projects Page](https://vercel.com/account-name/projects).
   - Copy the project names you want to delete.
   - *Tip*: You can use the console script below to quickly grab all project names from your current view.
2. **Configure the Extension**:
   - Open the extension side panel.
   - **Base URL**: Paste your Vercel account/team URL (e.g., `https://vercel.com/{account_name_or_team_name}-projects`).
   - **Project Names**: Paste your list of project names (one per line, i.e., newline separated list).
3. **Run**:
   - Choose your mode (**Step-by-Step** or **Fully Automated**).
   - Click **Start Deletion Process**.
   - Stay on the tab and watch the magic happen.

> [!TIP]
> **Quickly Copy Project Names**:
> Open DevTools (F12) on your Vercel projects page, paste this in the console, and hit Enter. Your project names are now in your clipboard:
> ```js
> copy(Array.from(document.querySelectorAll('span.col-start-1.row-start-1.min-w-0.overflow-hidden')).map(s => s.innerText.trim()).join('\n'));
> ```
If doesn't works in your case, copy the correct "class name" value of the project name element. For that follow the below steps:
1. Open DevTools (F12) on your Vercel projects page.
2. Right click on the project name and select "Inspect".
3. Copy the class name value.

---

## ❤️ Support the Developer

If this tool saved you from a potential "Vercel bill heart attack" or just saved you hours of clicking, consider donating. 

**Please Note**: I am a developer, not a customer support agent for Vercel. I do not want to deal with the hassle of refunds, so **please do not ask**. Your donation is a gift of appreciation for the time I've saved you.

<p>
  <a href="https://ko-fi.com/X8X51YFDGR">
    <img src="https://ko-fi.com/img/githubbutton_sm.svg" height="36" style="height:36px" alt="ko-fi">
  </a>
</p>

### 📱 Donate via UPI
Scan the QR code below or use the UPI ID: `katalogo@upi`

<img src="assets/katalogo.jpeg" width="200" alt="UPI QR Code">

---



*Built with ❤️ for developers who value their time and security.*
