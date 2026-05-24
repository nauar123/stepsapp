import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View, Button, TextInput, Platform, TouchableOpacity } from 'react-native';
import { useState, useEffect } from 'react';
import { app, database} from './firebase';
import { addDoc, collection } from 'firebase/firestore'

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

  // 🟢 NYT UI STATE
  const [showMenu, setShowMenu] = useState(false)
  const [activeTab, setActiveTab] = useState("today")

  const cameraRef = useRef(null) // ref til kameraet






//Alle useEffects samlet her for bedre overblik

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

// starter skridtælleer
useEffect(() => {

  const getSteps = async () => {

    // henter skridt fra midnat til nu
    const end = new Date()

    const start = new Date()
    start.setHours(0,0,0,0) // starter fra midnat

    // henter skridt fra pedometeret
    const result = await Pedometer.getStepCountAsync(start, end)

    // gemmer skridt i state
    setSteps(result.steps)
  }

  // kalder funktionen for at hente skridt
  getSteps()

}, [])


//  useEffect der tjekker om mål er nået, og hvis ja, spiller lyd, viser kamera og gemmer streak i Firestore
useEffect(() => {

  const saveStreak = async () => {
    if (goal != "" && steps >= Number(goal) && !goalReached) {

      setGoalReached(true)
      playSound()

      //  VISER KAMERA KUN HER
      setShowCamera(true)

      // ✅ GEMMER STREAK
      await addDoc(collection(database, "streaks"), {
        userId: userId,
        date: new Date().toISOString().split("T")[0]
      })

      // ✅ GEMMER HISTORIK (OGSÅ SELVOM DU IKKE TAGER BILLEDE)
      await addDoc(collection(database, "history"), {
        userId: userId,
        date: new Date().toISOString().split("T")[0],
        steps: steps,
        goal: Number(goal),
        image: null,
        reached: true
      })
    }
  }

  saveStreak()

}, [steps])



//tilladelse til kamera
useEffect(() => {
  Camera.requestCameraPermissionsAsync().then(({ status }) => {
    setHasPermission(status === 'granted') 
  })
}, [])

// 🔊 afspiller lyd 
async function playSound()
{
  const { sound } = await Audio.Sound.createAsync(
  require('./assets/success.mp3')
  );
  await sound.playAsync(); 
}

// useEffect der loader historik,streak og mål når userId ændres
useEffect(() => {
  if (userId) {
    loadHistory()
    loadGoal()
    loadStreak()
  }
}, [userId])


//  RESETTER goalReached hver gang app starter
useEffect(() => {
  setGoalReached(false)
}, [])







//Alle FUNKTIONER samlet her for bedre overblik

// HENTER STREAKS FRA FIRESTORE
async function loadStreak()
 {  const q = query(   
   collection(database, "streaks"),  
     where("userId", "==", userId)  ) 
     
     const querySnapshot = await getDocs(q) 

      setStreak(querySnapshot.size)}



// TAGER BILLEDE (KAMERA)
async function takePicture() {
  if (cameraRef.current) {
    const result = await cameraRef.current.takePictureAsync()
    setPhoto(result.uri)


    // Alt det
    await addDoc(collection(database, "history"), {
      userId: userId,
      date: new Date().toISOString().split("T")[0],// gemmer kun dato, ikke tid
      steps: steps,
      goal: Number(goal),
      image: result.uri, // gemmer billede i Firestore
      reached: true
    })

    setShowCamera(false)
    loadHistory()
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




// log ind
async function login() {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      enteredEmail,
      enteredPassword
    )
    console.log("logget ind " + userCredential.user.uid)
  } catch (error) {
    console.log("login fejl " + error)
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

    // 🔵 gemmer bruger i Firestore
    await addDoc(collection(database, "users"), {
      userId: userCredential.user.uid,
      email: enteredEmail
    })

  } catch (error) {
    alert("Signup fejl: " + error.message)
  }
}

//  Gemmer DAGLIGT MÅL
async function saveGoal() {
  try {
    await addDoc(collection(database, "goals"), {
      userId: userId,
      date: new Date().toISOString().split("T")[0],  
      email: auth.currentUser.email,
      goal: Number(goal)
    })
    alert("Mål gemt!")
  } catch (error) {
    alert("Fejl: " + error.message)
  }
}

// log ud
async function sign_out() {
  await signOut(auth)
}



// UI RENDERING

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
      <>
        {history.map((item, index) => (
          <View key={index} style={styles.historyCard}>

            <Text>{item.date}</Text>
            <Text>{item.steps} skridt</Text>

            {item.image && (
              <Image
                source={{ uri: item.image }}
                style={{ width: 100, height: 100 }}
              />
            )}

          </View>
        ))}
      </>
    )}

{/* VISER KAMERA NÅR MÅL ER NÅET */}
{showCamera && (
  <View style={{flex: 1}}>
    <Camera ref={cameraRef} style={{flex: 1}} />

    <Button title="Tag billede" onPress={takePicture} />

    <Button
      title="Luk kamera"
      onPress={() => setShowCamera(false)}
    />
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
  justifyContent: 'center'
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
  backgroundColor: "rgba(0,0,0,0.4)", // 🔥 mørk baggrund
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
}

});