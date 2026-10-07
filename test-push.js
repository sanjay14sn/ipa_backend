const admin = require('firebase-admin');
const path = require('path');

// NOTE: You must have a service account JSON file downloaded from the Firebase Console.
// Go to Firebase Console -> Project Settings -> Service Accounts -> Generate New Private Key
// Update the path below to point to your service account key file.
const serviceAccountPath = path.resolve(__dirname, './serviceAccountKey.json');

try {
  const serviceAccount = require(serviceAccountPath);
  
  if (admin.apps.length === 0) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }

  // NOTE: Replace this with the device token you get from the Flutter app.
  // In Flutter, you can get it using: String? token = await FirebaseMessaging.instance.getToken();
  const registrationToken = 'YOUR_DEVICE_TOKEN_HERE';

  const message = {
    notification: {
      title: 'Test Notification',
      body: 'This is a test push notification from the backend terminal!'
    },
    // Optional: send data payload as well
    data: {
      route: '/home',
      test: 'true'
    },
    token: registrationToken
  };

  console.log('Sending push notification...');
  console.log(`To: ${registrationToken}`);
  
  admin.messaging().send(message)
    .then((response) => {
      console.log('Successfully sent message:', response);
      process.exit(0);
    })
    .catch((error) => {
      console.error('Error sending message:', error);
      process.exit(1);
    });

} catch (error) {
  if (error.code === 'MODULE_NOT_FOUND') {
    console.error('\n❌ ERROR: Could not find the serviceAccountKey.json file.');
    console.error(`Please place your Firebase service account JSON file at:\n${serviceAccountPath}\n`);
    console.error('You can download this from: Firebase Console -> Project Settings -> Service Accounts -> Generate New Private Key');
  } else {
    console.error('An error occurred:', error);
  }
}
