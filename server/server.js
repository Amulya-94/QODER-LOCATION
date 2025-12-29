const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Root route handler
app.get('/', (req, res) => {
  res.json({ message: 'Location Sharing Server is Running!' });
});

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/location-sharing', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
}).then(() => {
  console.log('Connected to MongoDB');
}).catch((err) => {
  console.error('Error connecting to MongoDB:', err);
  console.log('Running in offline mode - geofencing features will be limited');
});

// Import Zone model
const Zone = require('./models/Zone');

// Store connected users and their locations
const connectedUsers = new Map();

// Store user geofence status to track enter/exit events
const userGeofenceStatus = new Map();

// Helper function to calculate distance using Haversine formula
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Earth's radius in kilometers
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  const distance = R * c; // Distance in kilometers
  return distance * 1000; // Convert to meters
};

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Handle user joining with their ID
  socket.on('join', (userId) => {
    socket.userId = userId;
    connectedUsers.set(socket.id, { userId, location: null });
    console.log(`User ${userId} joined with socket ID: ${socket.id}`);
    
    // Send current locations of all users to the new user
    const allLocations = Array.from(connectedUsers.values())
      .filter(user => user.location)
      .map(user => ({ userId: user.userId, location: user.location }));
    
    socket.emit('all_locations', allLocations);
  });

  // Handle location updates
  socket.on('update_location', async (data) => {
    const { userId, location } = data;
    
    if (!connectedUsers.has(socket.id)) {
      connectedUsers.set(socket.id, { userId, location: null });
    }
    
    connectedUsers.get(socket.id).location = location;
    
    // Check geofences
    await checkGeofences(userId, location);
    
    // Broadcast location to all other users
    socket.broadcast.emit('location_update', { userId, location });
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    connectedUsers.delete(socket.id);
  });

  // Handle error
  socket.on('error', (error) => {
    console.error('Socket error:', error);
  });
});

// Function to check if user enters/exits geofences
const checkGeofences = async (userId, location) => {
  try {
    const zones = await Zone.find({});
    
    // Initialize user geofence status if not exists
    if (!userGeofenceStatus.has(userId)) {
      userGeofenceStatus.set(userId, new Map());
    }
    
    const userZones = userGeofenceStatus.get(userId);
    
    for (const zone of zones) {
      const distance = calculateDistance(
        location.latitude, 
        location.longitude, 
        zone.lat, 
        zone.lng
      );
      
      const wasInside = userZones.get(zone._id);
      const isInside = distance <= zone.radius;
      
      if (isInside && !wasInside) {
        // User entered the geofence
        console.log(`User ${userId} entered geofence: ${zone.name}`);
        userZones.set(zone._id, true);
        
        // Emit geofence alert to the user
        // Find the socket for this user
        for (let [socketId, userData] of connectedUsers.entries()) {
          if (userData.userId === userId) {
            io.to(socketId).emit('geofence_alert', {
              zoneId: zone._id,
              zoneName: zone.name,
              message: `You entered the zone: ${zone.name}`,
              type: 'enter'
            });
            break;
          }
        }
      } else if (!isInside && wasInside) {
        // User exited the geofence
        console.log(`User ${userId} exited geofence: ${zone.name}`);
        userZones.set(zone._id, false);
        
        // Emit geofence alert to the user
        // Find the socket for this user
        for (let [socketId, userData] of connectedUsers.entries()) {
          if (userData.userId === userId) {
            io.to(socketId).emit('geofence_alert', {
              zoneId: zone._id,
              zoneName: zone.name,
              message: `You exited the zone: ${zone.name}`,
              type: 'exit'
            });
            break;
          }
        }
      }
    }
  } catch (error) {
    console.error('Error checking geofences:', error);
  }
};

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});