import { lazy } from 'react';
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
const Cart = lazy(() => import('../features/cart/pages/Cart.jsx'));
import { ProtectedRoute } from '../features/auth/components/ProtectedRoute.jsx';
import PublicLayout from '../components/layout/PublicShell.jsx';
const DashboardLayout = lazy(() => import('../components/layout/DashboardLayout.jsx'));
import LearningRoute from '../features/auth/components/LearningRoute.jsx';
const Contact = lazy(() => import('../features/contacts/pages/Contact.jsx'));
const ActivateCourse = lazy(() => import('../features/enrollments/pages/ActivateCourse.jsx'));
const ManageContacts = lazy(() => import('../features/contacts/pages/ManageContacts.jsx'));
const AboutUs = lazy(() => import('../features/about/pages/AboutUs.jsx'));
const ManageAbout = lazy(() => import('../features/about/pages/ManageAbout.jsx'));

// Public
import Home from '../features/home/pages/Home.jsx';
const CourseList = lazy(() => import('../features/courses/pages/CourseList.jsx'));
const CourseDetail = lazy(() => import('../features/courses/pages/CourseDetail.jsx'));
const TabShop = lazy(() => import('../features/tabs/pages/TabShop.jsx'));
const TabOrder = lazy(() => import('../features/tabs/pages/TabOrder.jsx'));
const ManageTabs = lazy(() => import('../features/tabs/pages/ManageTabs.jsx'));

// Auth
const Login = lazy(() => import('../features/auth/pages/Login.jsx'));
const Register = lazy(() => import('../features/auth/pages/Register.jsx'));
const AccountRecovery = lazy(() => import('../features/auth/pages/AccountRecovery.jsx'));

// Dashboard
const Dashboard = lazy(() => import('../features/dashboard/pages/Dashboard.jsx'));
const Profile = lazy(() => import('../features/users/pages/Profile.jsx'));

// Student
const MaterialLibrary = lazy(() => import('../features/materials/pages/MaterialLibrary.jsx'));
const OrderHistory = lazy(() => import('../features/payments/pages/OrderHistory.jsx'));

// Admin
const ManageUsers = lazy(() => import('../features/users/pages/ManageUsers.jsx'));
const ManageCourses = lazy(() => import('../features/courses/pages/CourseManagement.jsx'));
const ManageCoupons = lazy(() => import('../features/payments/pages/ManageCoupons.jsx'));
const PaymentOperations = lazy(() => import('../features/payments/pages/PaymentOperations.jsx'));
const ManageMaterials = lazy(() => import('../features/materials/pages/ManageMaterials.jsx'));
const ManageLectures = lazy(() => import('../features/lectures/pages/ManageLectures.jsx'));
const SelfStudyLectures = lazy(() => import('../features/lectures/pages/SelfStudyLectures.jsx'));

const EnrollmentManage = lazy(() => import('../features/enrollments/pages/Registrations.jsx'));
const Messages = lazy(() => import('../features/chat/pages/Messenger.jsx'));
const Messenger = lazy(() => import('../features/chat/pages/Messenger.jsx'));

// Teacher

// Student

function LegacyOnlineRedirect() {
  const [params] = useSearchParams();
  const enrollment = params.get('enrollment');
  return <Navigate to={enrollment ? `/student/orders?enrollment=${encodeURIComponent(enrollment)}` : '/activate'} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public Pages */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/courses" element={<CourseList />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/courses/:slug" element={<CourseDetail />} />
        <Route path="/tabs" element={<TabShop />} />
        <Route path="/about" element={<AboutUs />} />
        <Route path="/contact" element={<Messenger publicPage />} />
        <Route path="/contact/request" element={<Contact />} />
        <Route path="/activate" element={<ActivateCourse />} />
        <Route path="/tabs/orders/:id" element={<TabOrder />} />
      </Route>
    
      {/* Auth */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<AccountRecovery key="forgot" />} />
      <Route path="/reset-password" element={<AccountRecovery key="reset" />} />
      <Route path="/verify-email" element={<AccountRecovery key="verify" />} />
    
      {/* Dashboard (Protected) */}
      <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<LearningRoute><Dashboard /></LearningRoute>} />
        <Route path="/profile" element={<Profile />} />
    
        {/* Student */}
        <Route path="/student/courses" element={<Navigate to="/student/lectures" replace />} />
        <Route path="/student/materials" element={<ProtectedRoute roles={['student']}><LearningRoute><MaterialLibrary /></LearningRoute></ProtectedRoute>} />
        <Route path="/student/online" element={<ProtectedRoute roles={['student']}><LegacyOnlineRedirect /></ProtectedRoute>} />
        <Route path="/student/lectures" element={<ProtectedRoute roles={['student']}><LearningRoute feature="selfPaced"><SelfStudyLectures /></LearningRoute></ProtectedRoute>} />
        <Route path="/student/orders" element={<ProtectedRoute roles={['guest', 'student']}><OrderHistory /></ProtectedRoute>} />
        <Route path="/consultations" element={<Messages />} />
    
        {/* Admin */}
        <Route path="/admin/users" element={<ProtectedRoute roles={['admin']}><ManageUsers /></ProtectedRoute>} />
        <Route path="/admin/contacts" element={<ProtectedRoute roles={['admin']}><ManageContacts /></ProtectedRoute>} />
        <Route path="/admin/about" element={<ProtectedRoute roles={['admin']}><ManageAbout /></ProtectedRoute>} />
        <Route path="/admin/courses" element={<ProtectedRoute roles={['admin']}><ManageCourses /></ProtectedRoute>} />
        <Route path="/admin/lectures" element={<ProtectedRoute roles={['admin']}><ManageLectures /></ProtectedRoute>} />
        <Route path="/admin/categories" element={<ProtectedRoute roles={['admin']}><Navigate to="/admin/courses?view=categories" replace /></ProtectedRoute>} />
        <Route path="/admin/coupons" element={<ProtectedRoute roles={['admin']}><ManageCoupons /></ProtectedRoute>} />
        <Route path="/admin/payment-operations" element={<ProtectedRoute roles={['admin']}><PaymentOperations /></ProtectedRoute>} />
        <Route path="/admin/tabs" element={<ProtectedRoute roles={['admin']}><ManageTabs /></ProtectedRoute>} />
        <Route path="/admin/materials" element={<ProtectedRoute roles={['admin', 'teacher']}><ManageMaterials /></ProtectedRoute>} />
    
        <Route path="/admin/enrollments" element={<ProtectedRoute roles={['admin']}><EnrollmentManage /></ProtectedRoute>} />
    
        {/* Teacher */}
        <Route path="/teacher/materials" element={<ProtectedRoute roles={['teacher', 'admin']}><ManageMaterials /></ProtectedRoute>} />
      </Route>
    
      {/* Catch all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
