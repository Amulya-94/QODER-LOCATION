import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  PermissionsAndroid,
  Platform,
  SafeAreaView,
  Dimensions
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import io from 'socket.io-client';
import Constants from 'expo-constants';

// Define your server URL - update this to your actual server IP when running on physical device
const SERVER_URL = 'http://192.168.55.107:5000'; // Server runs on port 5000, Expo client on port 8083
const LOCATION_TASK_NAME = 'background-location-task';

// Request notification permissions
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function App() {
  const [location, setLocation] = useState(null);
  const [friends, setFriends] = useState({});
  const [errorMsg, setErrorMsg] = useState(null);
  const [socket, setSocket] = useState(null);
  const [userId, setUserId] = useState('user_' + Math.random().toString(36).substr(2, 9));
  const [foregroundServiceStarted, setForegroundServiceStarted] = useState(false);
  
  const mapRef = useRef(null);

  // Request location permissions
  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Permission to access location was denied');
        return;
      }

      let location = await Location.getCurrentPositionAsync({});
      setLocation(location.coords);

      // Start background location tracking if on Android
      if (Platform.OS === 'android') {
        await startBackgroundLocation();
      }

      // Start location watching
      await startLocationWatching();
    })();
  }, []);

  // Initialize socket connection
  useEffect(() => {
    const newSocket = io(SERVER_URL);
    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('Connected to server');
      // Join the socket room with user ID
      newSocket.emit('join', userId);
    });

    // Listen for location updates from other users
    newSocket.on('location_update', (data) => {
      setFriends(prevFriends => ({
        ...prevFriends,
        [data.userId]: data.location
      }));
    });

    // Listen for all locations when user joins
    newSocket.on('all_locations', (locations) => {
      const friendsObj = {};
      locations.forEach(loc => {
        friendsObj[loc.userId] = loc.location;
      });
      setFriends(friendsObj);
    });

    // Listen for geofence alerts
    newSocket.on('geofence_alert', (data) => {
      console.log('Geofence alert:', data);
      showGeofenceAlert(data);
    });

    // Clean up socket connection
    return () => {
      newSocket.close();
    };
  }, [userId]);

  // Start background location tracking
  const startBackgroundLocation = async () => {
    // Request background location permission on Android
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION,
        {
          title: 'Background Location Permission',
          message: 'This app needs access to your location even when not in use to provide location sharing features.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      
      if (granted === PermissionsAndroid.RESULTS.GRANTED) {
        // Start background location task
        if (!TaskManager.isTaskDefined(LOCATION_TASK_NAME)) {
          TaskManager.defineTask(LOCATION_TASK_NAME, ({ data, error }) => {
            if (error) {
              console.error('Location task error:', error);
              return;
            }
            
            if (data) {
              const { locations } = data;
              const latestLocation = locations[0];
              
              // Update state and emit to server
              setLocation(latestLocation.coords);
              
              if (socket) {
                socket.emit('update_location', {
                  userId: userId,
                  location: latestLocation.coords
                });
              }
            }
          });
        }
        
        // Start the background location task
        await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 5000, // Update every 5 seconds
          distanceInterval: 10, // Update every 10 meters
          showsBackgroundLocationIndicator: true,
        });
        
        setForegroundServiceStarted(true);
      }
    }
  };

  // Start location watching
  const startLocationWatching = async () => {
    let watchId = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 5000, // Update every 5 seconds
        distanceInterval: 10, // Update every 10 meters
      },
      (newLocation) => {
        setLocation(newLocation.coords);
        
        // Emit location update to server
        if (socket) {
          socket.emit('update_location', {
            userId: userId,
            location: newLocation.coords
          });
        }
      }
    );
    
    return watchId;
  };

  // Show geofence alert
  const showGeofenceAlert = async (data) => {
    // Determine notification title and sound based on type
    const title = data.type === 'enter' ? 'Geofence Entered' : 'Geofence Exited';
    const sound = data.type === 'enter' ? 'default' : 'default';
    
    // Show local notification
    await Notifications.scheduleNotificationAsync({
      content: {
        title: title,
        body: data.message,
        sound: sound,
      },
      trigger: null,
    });

    // Show alert dialog
    Alert.alert(
      title,
      data.message,
      [
        { text: "OK", onPress: () => console.log("OK Pressed") }
      ]
    );
  };

  // Handle region change to fit all markers
  const fitAllMarkers = () => {
    if (!mapRef.current) return;

    // Create array of markers to fit
    const markers = [
      { latitude: location?.latitude, longitude: location?.longitude }
    ];

    for (const friendId in friends) {
      markers.push({
        latitude: friends[friendId].latitude,
        longitude: friends[friendId].longitude
      });
    }

    // Filter out null/undefined coordinates
    const validMarkers = markers.filter(marker => 
      marker.latitude && marker.longitude
    );

    if (validMarkers.length > 0) {
      mapRef.current.fitToCoordinates(validMarkers, {
        edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
        animated: true,
      });
    }
  };

  useEffect(() => {
    if (location && Object.keys(friends).length > 0) {
      setTimeout(fitAllMarkers, 1000); // Delay to ensure markers are rendered
    }
  }, [location, friends]);

  let text = 'Waiting for location...';
  if (errorMsg) {
    text = errorMsg;
  } else if (location) {
    text = `Lat: ${location.latitude}, Lng: ${location.longitude}`;
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerText}>Real-Time Location Sharing</Text>
        <Text style={styles.statusText}>User ID: {userId}</Text>
      </View>
      
      <View style={styles.mapContainer}>
        {location ? (
          <MapView
            ref={mapRef}
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            initialRegion={{
              latitude: location.latitude,
              longitude: location.longitude,
              latitudeDelta: 0.0922,
              longitudeDelta: 0.0421,
            }}
          >
            {/* Current user marker */}
            <Marker
              coordinate={{
                latitude: location.latitude,
                longitude: location.longitude,
              }}
              title="You"
              pinColor="blue"
            />
            
            {/* Friends markers */}
            {Object.keys(friends).map((friendId) => {
              const friendLocation = friends[friendId];
              if (!friendLocation) return null;
              
              return (
                <Marker
                  key={friendId}
                  coordinate={{
                    latitude: friendLocation.latitude,
                    longitude: friendLocation.longitude,
                  }}
                  title={`Friend ${friendId}`}
                  pinColor="red"
                />
              );
            })}
          </MapView>
        ) : (
          <View style={styles.mapPlaceholder}>
            <Text style={styles.placeholderText}>Loading map...</Text>
          </View>
        )}
      </View>
      
      <View style={styles.infoContainer}>
        <Text style={styles.infoText}>{text}</Text>
        {foregroundServiceStarted && (
          <Text style={styles.serviceText}>✓ Background location tracking active</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    padding: 15,
    backgroundColor: '#f8f9fa',
    borderBottomWidth: 1,
    borderBottomColor: '#dee2e6',
  },
  headerText: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  statusText: {
    fontSize: 12,
    textAlign: 'center',
    color: '#6c757d',
    marginTop: 5,
  },
  mapContainer: {
    flex: 1,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  mapPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    fontSize: 16,
    color: '#6c757d',
  },
  infoContainer: {
    padding: 15,
    backgroundColor: '#f8f9fa',
    borderTopWidth: 1,
    borderTopColor: '#dee2e6',
  },
  infoText: {
    textAlign: 'center',
    marginBottom: 5,
  },
  serviceText: {
    textAlign: 'center',
    color: '#28a745',
    fontWeight: 'bold',
  },
});