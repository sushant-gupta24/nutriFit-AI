import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { AppLayout } from './components/AppLayout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { ExercisePage } from './pages/ExercisePage'
import { AssistantPage } from './pages/AssistantPage'
import { FoodPage } from './pages/FoodPage'
import { GroceryPage } from './pages/GroceryPage'
import { HistoryPage } from './pages/HistoryPage'
import { KitchenPage } from './pages/KitchenPage'
import { NearbyShopsPage } from './pages/NearbyShopsPage'
import { Landing } from './pages/Landing'
import { NutritionTestPage } from './pages/NutritionTestPage'
import { ProfilePage } from './pages/ProfilePage'
import { SeasonalPage } from './pages/SeasonalPage'
import { WaterPage } from './pages/WaterPage'
import './App.css'

function App() {
  return <BrowserRouter><AuthProvider><Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/signup" element={<AuthPage mode="signup" />} />
    <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
    <Route path="/reset-password" element={<AuthPage mode="reset" />} />
    <Route element={<ProtectedRoute />}><Route path="/app" element={<AppLayout />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<Dashboard />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="nutrition-test" element={<NutritionTestPage />} />
      <Route path="food" element={<FoodPage />} />
      <Route path="kitchen" element={<KitchenPage />} />
      <Route path="exercise" element={<ExercisePage />} />
      <Route path="exercise/:exerciseId" element={<ExercisePage />} />
      <Route path="history" element={<HistoryPage />} />
      <Route path="grocery" element={<GroceryPage />} />
      <Route path="water" element={<WaterPage />} />
      <Route path="seasonal" element={<SeasonalPage />} />
      <Route path="assistant" element={<AssistantPage />} />
      <Route path="shops" element={<NearbyShopsPage />} />
    </Route></Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></AuthProvider></BrowserRouter>
}

export default App
