import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Header } from "../features/header/header";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  return (
    <>
      <Header />
      <Outlet />
    </>
  )
}
