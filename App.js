import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View, Button, TextInput, Platform, TouchableOpacity, ScrollView } from 'react-native';
import { useState, useEffect } from 'react';
import { app, database, storage } from './firebase'; // storage tilføjet
import { addDoc, collection } from 'firebase/firestore'
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage' // til at uploade billeder til Firebase Storage

import { 
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signOut,
  initializeAuth
} from 'firebase/auth';  

// en listener der specifikt er lavet til at håndtere log ind og ud (onAuthStateChanged)
import { getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pedometer } from 'expo-sensors'
import { Audio } from 'expo-av'
import { getDocs, query, where } from 'firebase/firestore' // importerer funktioner til at hente data fra Firestore
import { Camera } from 'expo-camera'
import { Image } from 'react-native'
import { useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { updateDoc, doc } from 'firebase/firestore'
import * as ImagePicker from 'expo-image-picker'


//Login og auth er forskelligt på web og nativenpx expo install expo-av
let auth 
if (Platform.OS === "web") {
  auth = getAuth(app)
} else {
  // AsyncStorage gemmer login session
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage)
  })
}


export default function App() {

//alle state variabler samlet her i toppen for bedre overblik
  const [enteredEmail, setEnteredEmail] = useState("")
  const [enteredPassword, setEnteredPassword] = useState("")
  const [userId, setUserId] = useState(null)
  //  STATE til dagligt mål
  const [goal, setGoal] = useState("")
  // state til skridt
  const [steps, setSteps] = useState(0)
  const [showGoalInput, setShowGoalInput] = useState(false)
  const [goalReached, setGoalReached] = useState(false)
  const [streak, setStreak] = useState(0)
  const [hasPermission, setHasPermission] = useState(null)
  const [showCamera, setShowCamera] = useState(false) // state til at vise kamera
  const [history, setHistory] = useState([]) // state til at gemme historik af mål og skridt
  const [photo, setPhoto] = useState(null) // state til at gemme det tagne billede

  //  NYT UI STATE
  const [showMenu, setShowMenu] = useState(false)
  const [activeTab, setActiveTab] = useState("today")

  const cameraRef = useRef(null) // ref til kameraet
  const [editingDate, setEditingDate] = useState(null) // state til at holde styr på hvilken dato der redigeres på (for at kunne gemme billede på den rigtige dag i historikken)


//ALLE USEEFFECTS samlet her for bedre overblik

  // listener der holder øje med login
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUserId(currentUser.uid)
      } else {
        setUserId(null)
      }
    })
    return () => { unsubscribe() }
  }, [])


// useEffect der henter skridt og lytter efter nye skridt
useEffect(() => {

  let subscription

  const setupSteps = async () => {

    const end = new Date()
    const start = new Date()
    start.setHours(0,0,0,0)

    //  henter det du HAR gået allerede
    const result = await Pedometer.getStepCountAsync(start, end)

    setSteps(result.steps)

    //  lytter til nye skridt efter app er åbnet
    subscription = Pedometer.watchStepCount(stepUpdate => {
      setSteps(prev => prev + stepUpdate.steps)
    })
  }

  setupSteps()

  return () => {
    if (subscription) {
      subscription.remove()
    }
  }

}, [])

//  useEffect der tjekker om mål er nået, og hvis ja, spiller lyd, viser kamera og gemmer i Firestore
useEffect(() => {

  const saveStreak = async () => {
    if (goal != "" && steps >= Number(goal) && !goalReached && userId) {

      // tjek om der allerede er en history for i dag
      const today = new Date().toISOString().split("T")[0]
      const q = query(
        collection(database, "history"),
        where("userId", "==", userId),
        where("date", "==", today)
      )
      const snap = await getDocs(q)

      // hvis der allerede er en post for i dag, sæt bare goalReached til true og stop
      if (!snap.empty) {
        setGoalReached(true)
        return
      }

      // ellers opret ny streak og history
      setGoalReached(true)
      playSound()
      setEditingDate(null)
      setShowCamera(true)

      const today2 = new Date().toISOString().split("T")[0]

      await addDoc(collection(database, "streaks"), {
        userId: userId,
        date: today2
      })

      await addDoc(collection(database, "history"), {
        userId: userId,
        date: today2,
        steps: steps,
        goal: Number(goal),
        image: null,
        reached: true
      })

      loadStreak()
      loadHistory()
    }
  }

  saveStreak()

}, [steps, goalReached, userId, goal])



//tilladelse til kamera
useEffect(() => {
  Camera.requestCameraPermissionsAsync().then(({ status }) => {
    setHasPermission(status === 'granted') 
  })
}, [])


// useEffect der loader historik, streak og mål når userId ændres
useEffect(() => {
  if (userId) {
    loadHistory()
    loadGoal()
    loadStreak()
  }
}, [userId])


// RESETTER goalReached hvis det er en ny dag
useEffect(() => {
  const checkDate = async () => {
    const today = new Date().toISOString().split("T")[0]
    const lastDate = await AsyncStorage.getItem("lastGoalDate")
    if (lastDate !== today) {
      // ny dag - reset så målet kan nås igen
      setGoalReached(false)
      await AsyncStorage.setItem("lastGoalDate", today)
    }
  }
  checkDate()
}, [])

useEffect(() => {
  const loadLocalGoal = async () => {
    const savedGoal = await AsyncStorage.getItem("userGoal")
    if (savedGoal) {
      setGoal(savedGoal)
    }
  }

  loadLocalGoal()
}, [])


//Alle FUNKTIONER samlet her for bedre overblik

// HENTER STREAKS FRA FIRESTORE
async function loadStreak() {
  const q = query(   
    collection(database, "streaks"),  
    where("userId", "==", userId)
  ) 
  const querySnapshot = await getDocs(q) 
  setStreak(querySnapshot.size)
}


// 🔊 afspiller lyd 
async function playSound() {
  const { sound } = await Audio.Sound.createAsync(
    require('./assets/success.mp3')
  );
  await sound.playAsync(); 
}


// tager billede og uploader til Firebase Storage - gemmer URL i Firestore
async function takePicture(targetDate) {
  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) { alert("Tillad kamera adgang!"); return }

  let result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.3,
  })

  if (!result.canceled) {
    try {
      const imageUri = result.assets[0].uri

      // henter billedet som blob så det kan uploades til Firebase Storage
      const response = await fetch(imageUri)
      const blob = await response.blob()

      // opretter en unik filsti i Storage med userId og tidsstempel
      const filename = `images/${userId}/${Date.now()}.jpg`
      const imageRef = storageRef(storage, filename)

      // uploader billedet til Firebase Storage
      await uploadBytes(imageRef, blob)

      // henter den offentlige URL til billedet
      const downloadURL = await getDownloadURL(imageRef)

      const dateToSave = targetDate || new Date().toISOString().split("T")[0]

      // gemmer URL i Firestore history
      await addDoc(collection(database, "history"), {
        userId, date: dateToSave,
        steps, goal: Number(goal),
        image: downloadURL, reached: true
      })

      setEditingDate(null)
      setShowCamera(false)
      loadHistory()

    } catch (error) {
      alert("Fejl: " + error.message)
    }
  }
}


// HENTER HISTORIK FRA FIRESTORE
async function loadHistory() {
  const q = query(
    // henter data fra "history" collection i Firestore
    collection(database, "history"),
    // filtrerer på userId for kun at hente data for den aktuelle bruger
    where("userId", "==", userId)
  )
  const querySnapshot = await getDocs(q)
  const list = []
  querySnapshot.forEach(doc => {
    list.push(doc.data())
  })
  list.sort((a, b) => b.date.localeCompare(a.date))
  setHistory(list)
}


// HENTER SENESTE MÅL FRA FIRESTORE
async function loadGoal() {

  const q = query(
    collection(database, "goals"),
    where("userId", "==", userId)
  )

  const querySnapshot = await getDocs(q)

  let latestGoal = null
  let latestDate = ""

  querySnapshot.forEach(doc => {
    const data = doc.data()

    if (!latestDate || data.date > latestDate) {
      latestDate = data.date
      latestGoal = data.goal
    }
  })

  if (latestGoal !== null) {
    setGoal(String(latestGoal))
  }
}


// GEMMER MÅL I FIRESTORE og AsyncStorage
async function saveGoal() {
  try {
    await addDoc(collection(database, "goals"), {
      userId: userId,
      date: new Date().toISOString().split("T")[0],  
      email: auth.currentUser.email,
      goal: Number(goal)
    })

    // GEM LOKALT
    await AsyncStorage.setItem("userGoal", goal)

    alert("Mål gemt!")
  } catch (error) {
    alert("Fejl: " + error.message)
  }
}


// opret bruger
async function signup() {
  try {
    const userCredential = await createUserWithEmailAndPassword(
      auth,
      enteredEmail,
      enteredPassword
    )

    alert("Oprettet ny bruger: " + userCredential.user.uid)

    //GEMMER bruger i Firestore
    await addDoc(collection(database, "users"), {
      userId: userCredential.user.uid,
      email: enteredEmail
    })

  } catch (error) {
    alert("Signup fejl: " + error.message)
  }
}


// log ind 
async function login() {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      enteredEmail,
      enteredPassword
    )
    alert("logget ind " + userCredential.user.uid)
  } catch (error) {
    alert("login fejl " + error.message)
  }
}


// log ud
async function sign_out() {
  await signOut(auth)
}


// UI RENDERING //
return (
<View style={styles.container}>

{/* hvis user IKKE er logget ind */}
{ !userId &&
  <>
    <Text>Login</Text>

    <TextInput placeholder='Email' onChangeText={setEnteredEmail} value={enteredEmail} style={styles.input} />
    <TextInput placeholder='Password' onChangeText={setEnteredPassword} value={enteredPassword} secureTextEntry style={styles.input} />

    <Button title='Log in' onPress={login} />
    <Button title='Signup' onPress={signup} />
  </>
}


{/* hvis user ER logget ind */}
{ userId &&
  <>

    {/* I DAG TAB */}
    {activeTab === "today" && (
      <>
        <View style={styles.card}>
          <Text style={styles.title}>I dag</Text>

          <Text style={styles.steps}>
            {steps}
          </Text>

          <Text style={styles.goal}>
            af {goal || "0"} skridt
          </Text>
        </View>

        {goal !== "" && steps >= Number(goal) && (
          <Text style={styles.success}>
            🎉 MÅL NÅET!
          </Text>
        )}

        <Text style={styles.streak}>
          🔥 {streak} dage
        </Text>
      </>
    )}

{/* HISTORIK TAB */}
{activeTab === "history" && (
  <ScrollView style={{ width: "100%", marginBottom: 80 }}>
    {history.map((item, index) => (
      <View key={index} style={styles.historyCard}>
        <Text>{item.date}</Text>
        <Text>{item.steps} skridt</Text>
        {item.image ? (
          <Image source={{ uri: item.image }} style={{ width: 100, height: 100 }} />
        ) : (
          <TouchableOpacity
            style={styles.cameraButton}
            onPress={() => {
              setEditingDate(item.date)
              setShowCamera(true)
            }}
          >
            <Text style={styles.cameraText}>📷 Tilføj billede</Text>
          </TouchableOpacity>
        )}
      </View>
    ))}
  </ScrollView>
)}

{/* KAMERA */}
{showCamera && (
  <View style={styles.cameraOverlay}>

    <View style={styles.cameraBox}>

      <Text style={styles.goalTitle}>
        📷 Tag et billede
      </Text>

      <TouchableOpacity
        style={styles.cameraButton}
        onPress={() => takePicture(editingDate)}
      >
        <Text style={styles.cameraText}>Tag billede</Text>
      </TouchableOpacity>

      <TouchableOpacity 
        style={styles.cameraCloseButton}
        onPress={() => { setShowCamera(false); setEditingDate(null) }} // nulstil dato når man lukker
      >
        <Text style={styles.cameraText}>Luk kamera</Text>
      </TouchableOpacity>

    </View>

  </View>
)}


{/* MENU */}
<View style={styles.menuButton}>
  <TouchableOpacity onPress={() => setShowMenu(!showMenu)}>
    <Ionicons name="menu" size={30} />
  </TouchableOpacity>
</View>

{showMenu && (
  <View style={styles.menuBox}>
    <Button title="Sæt mål" onPress={() => {setShowGoalInput(true); setShowMenu(false)}} />
    <Button title="Log ud" onPress={sign_out} />
  </View>
)}


{/* TIL AT SÆTTE MÅL */}
{showGoalInput && (
  <View style={styles.overlay}>

    <View style={styles.goalBox}>

      <Text style={styles.goalTitle}>
        🎯 Sæt dit mål
      </Text>

      <TextInput
        placeholder='fx 10000 skridt'
        onChangeText={setGoal}
        value={goal}
        style={styles.goalInput}
        keyboardType="numeric"
      />

      <Button
        title='Gem mål'
        onPress={() => {
          saveGoal()
          setShowGoalInput(false)
        }}
      />

      <Button
        title='Luk'
        onPress={() => setShowGoalInput(false)}
      />

    </View>

  </View>
)}


{/* 🔵 BOTTOM TABS */}
<View style={styles.tabBar}>
  <TouchableOpacity onPress={() => setActiveTab("today")}>
    <Ionicons name="walk" size={30} />
  </TouchableOpacity>

  <TouchableOpacity onPress={() => setActiveTab("history")}>
    <Ionicons name="time" size={30} />
  </TouchableOpacity>
</View>

  </>
}

<StatusBar style="auto" />
</View>
);
}


// STYLES
const styles = StyleSheet.create({

container: {
  flex: 1,
  backgroundColor: '#f2f2f2',
  alignItems: 'center',
  justifyContent: 'flex-start',
  paddingTop: 60
},

input: {
  borderWidth: 1,
  width: 200,
  margin: 5,
  padding: 5,
},

card: {
  backgroundColor: "white",
  padding: 30,
  borderRadius: 20,
  alignItems: "center",
  width: "85%",
},

title: {
  fontSize: 18,
  color: "gray"
},

steps: {
  fontSize: 50,
  fontWeight: "bold"
},

goal: {
  fontSize: 16,
  color: "gray"
},

success: {
  color: "#2ecc71",
  fontSize: 22,
  marginTop: 15
},

streak: {
  marginTop: 10
},

historyCard: {
  backgroundColor: "white",
  padding: 15,
  borderRadius: 15,
  marginTop: 10,
  width: "85%"
},

menuButton: {
  position: "absolute",
  top: 50,
  right: 20
},

menuBox: {
  position: "absolute",
  top: 80,
  right: 20,
  backgroundColor: "white",
  padding: 10,
  borderRadius: 10
},

tabBar: {
  position: "absolute",
  bottom: 0,
  width: "100%",
  flexDirection: "row",
  justifyContent: "space-around",
  padding: 20,
  backgroundColor: "white"
},

goalTitle: {
  fontSize: 20,
  fontWeight: "bold",
  marginBottom: 15
},

overlay: {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: "rgba(0,0,0,0.4)", // mørk baggrund
  justifyContent: "center",
  alignItems: "center"
},

goalBox: {
  backgroundColor: "white",
  padding: 25,
  borderRadius: 20,
  width: "80%",
  alignItems: "center"
},

goalInput: {
  borderWidth: 1,
  borderColor: "#ccc",
  width: "100%",
  padding: 10,
  borderRadius: 10,
  marginBottom: 15,
  textAlign: "center"
}, 

cameraOverlay: {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: "rgba(0,0,0,0.4)",
  justifyContent: "center",
  alignItems: "center"
},

cameraBox: {
  backgroundColor: "white",
  padding: 25,
  borderRadius: 20,
  width: "80%",
  alignItems: "center"
},

cameraButton: {
  backgroundColor: "#2ecc71",
  padding: 15,
  borderRadius: 10,
  marginBottom: 10,
  width: "100%",
  alignItems: "center"
},

cameraCloseButton: {
  backgroundColor: "#e74c3c",
  padding: 15,
  borderRadius: 10,
  width: "100%",
  alignItems: "center"
},

cameraText: {
  color: "white",
  fontWeight: "bold"
}

});