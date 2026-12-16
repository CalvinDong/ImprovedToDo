import { createBrowserRouter, Navigate } from "react-router-dom";
import AuthRoute from "./features/auth/authRoute";
import RootLayout from "./layouts/rootLayout";
import AllTasksPage from "./pages/allTasksPage";
import WeekPage from "./pages/weekPage";
import SettingsPage from "./pages/settingsPage";
import ListPage from "./pages/listPage";
import ProfilePage from "./pages/profilePage";
import NotFoundPage from "./pages/notFoundPage";
import RouteErrorPage from "./pages/routeErrorPage";
import LogoutPage from "./pages/logoutPage";
import LoginPage from "./pages/loginPage";
import AuthCallbackPage from "./features/auth/authCallbackPage";
import LandingPage from "./pages/landingPage";
//import AppPage from "../pages/AppPage";
//import TasksPage from "../pages/TasksPage";
//import App from "./App";


export const router = createBrowserRouter([
  {
    path: "/",
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <LandingPage />},
      { path: "auth/callback", element: <AuthCallbackPage />},
      { path: "login", element: <LoginPage />},
    ]
  },
  {
    path: "/",
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: "logout-page", element: <LogoutPage /> },
    ],
  },
  {
    // AuthRoute wraps the layout, not the pages, so that the pages can read
    // RootLayout's outlet context.
    path: "/",
    element: <AuthRoute />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <RootLayout />,
        children: [
          { path: "home", element: <Navigate to="/the-week" replace /> },
          { path: "the-week", element: <WeekPage /> },
          { path: "all-tasks", element: <AllTasksPage /> },
          { path: "lists/:listId", element: <ListPage /> },
          { path: "settings", element: <SettingsPage /> },
          { path: "profile", element: <ProfilePage /> },
          // Any other address, shown beside the navigation panel.
          { path: "*", element: <NotFoundPage /> },
          //{ path: "app/tasks", element: <TasksPage /> },
        ],
      },
    ],
  }
]);
