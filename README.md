# Real-Time Location Sharing & Geofencing App

A production-ready real-time location sharing application with geofencing capabilities built with React Native, Expo, Node.js, and Socket.io.

## Features

- Real-time location sharing between users
- Live map display with user markers
- Geofencing with entry/exit alerts
- Background location tracking
- Local push notifications for geofence events
- Cross-platform compatibility (iOS/Android)

## Tech Stack

### Frontend
- React Native with Expo (SDK 50+)
- react-native-maps for map display
- expo-location for location services
- expo-task-manager for background tasks
- socket.io-client for real-time communication

### Backend
- Node.js with Express
- Socket.io for real-time events
- MongoDB with Mongoose for data storage
- Haversine formula for distance calculations

## Setup Instructions

### Server Setup

1. Navigate to the server directory:
```bash
cd server
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables (optional):
Create a `.env` file in the server directory:
```
MONGODB_URI=mongodb://localhost:27017/location-sharing
PORT=5000
```

4. Start the server:
```bash
npm start
# or for development with auto-restart:
npm run dev
```

### Client Setup

1. Navigate to the client directory:
```bash
cd client
```

2. Install dependencies:
```bash
npm install
```

3. Update the server URL in `App.js`:
- Find the line with `SERVER_URL = 'http://192.168.55.107:5000'`
- Replace with your actual server IP address if different
- For testing on the same machine: `http://localhost:5000`
- For testing on a physical device: Use your computer's local IP address

4. Start the Expo development server:
```bash
npx expo start
```

## Running on Physical Device

1. Make sure your phone and computer are on the same WiFi network
2. Check your computer's local IP address:
   - Windows: `ipconfig`
   - Mac/Linux: `ifconfig` or `ip addr`
3. Update the `SERVER_URL` in `client/App.js` with your computer's IP address if needed
4. On your phone, install Expo Go app (SDK 50 compatible version)
5. In Expo Go, scan the QR code from the terminal where Expo is running
   - Default Expo URL: `exp://192.168.55.107:8083`

## Expo Go SDK Compatibility

This project uses Expo SDK 50. If you have Expo Go SDK 54 installed on your device:

- Install the SDK 50 compatible version from: `https://expo.dev/go?sdkVersion=50&platform=android&device=true`
- Or upgrade the project to SDK 54 (requires dependency updates)

## Creating a Standalone APK

1. Install the EAS CLI:
```bash
npm install -g eas-cli
```

2. Login to Expo:
```bash
eas login
```

3. Build the app:
```bash
cd client
eas build --platform android
```

## Geofencing Setup

To create geofences, you'll need to add Zone documents to your MongoDB database:

```javascript
// Example zone document
{
  "name": "Office",
  "lat": 37.7749,
  "lng": -122.4194,
  "radius": 100  // in meters
}
```

## Permissions

The app requires the following permissions:
- Location access (foreground and background)
- Notifications

These are configured in `app.json` for Android and iOS.

## Architecture

- The server uses Socket.io to handle real-time communication between clients
- Location updates are sent every 10 meters or every 5 seconds
- The Haversine formula calculates distances for geofencing
- Background location tracking is enabled for Android using Expo Task Manager
- Geofence entry/exit events trigger local notifications

## Troubleshooting

- If location tracking stops when the app is in background, ensure background location permissions are granted
- For Android, make sure "Allow all the time" permission is granted for location
- Check that your server and client are on the same network when testing on physical devices
- If the map doesn't load, ensure you have Google Maps API key configured (for production)
- If you get "Project is incompatible with this version of Expo Go" error:
  - Either install the compatible Expo Go version (SDK 50) 
  - Or upgrade the project to match your Expo Go version (SDK 54)