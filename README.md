# Calisthenic Leaderboard: setup

## 1. Firebase
1. Create a project. Authentication > Sign-in method: enable Google and Email/Password.
2. Create a Firestore database and paste firestore.rules into its Rules tab (all access goes through the server).
3. Project settings > add a Web app and copy its config.
4. Project settings > Service accounts > Generate new private key. Never commit this file.

## 2. Render
Push this folder to GitHub, create a Web Service (build `npm install`, start `npm start`) and set:
- FIREBASE_SERVICE_ACCOUNT: the whole key file JSON
- FIREBASE_WEB_CONFIG: web config as strict JSON, e.g. {"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}
- CONTACT_EMAIL: your support email
- ADSENSE_CLIENT: ca-pub-XXXX (only once you have it)

Then add your Render domain under Firebase > Authentication > Settings > Authorized domains.
Run one instance (challenge sessions are held in memory).

## 3. APK
Open https://www.pwabuilder.com, enter your live URL, choose Android and download the package (APK for testing, AAB for Play).
Put the assetlinks.json it gives you in public/.well-known/ and add `app.use('/.well-known',express.static('public/.well-known'));` in server.js.

## 4. AdSense
Use a custom domain, add more original content to the Guide, then apply. For EEA/UK visitors turn on Google's consent message in AdSense > Privacy & messaging. Approval is Google's decision.

## Limits
Counting is an estimate from pose detection: test each move on a real phone and tune thresholds in read() in public/app.js.
The server rejects implausible results, but a determined cheater can still fake camera results. Do not attach cash prizes.
