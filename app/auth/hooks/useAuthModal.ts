"use client";

import { useState } from "react";

type AuthModalType = "login" | "register" | "recovery" | null;

export function useAuthModal() {
  const [modal, setModal] = useState<AuthModalType>(null);

  const openLogin = () => setModal("login");
  const openRegister = () => setModal("register");
  const openRecovery = () => setModal("recovery");
  const closeModal = () => setModal(null);

  return {
    modal,
    openLogin,
    openRegister,
    openRecovery,
    closeModal,
  };
}