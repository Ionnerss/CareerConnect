"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import styles from "./home.module.css";

export default function HomeNavigation() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  return (
    <header className={styles.header}>
      <div className={styles.navigation}>
        <Link href="/" className={styles.brand} aria-label="CareerConnect home">
          <span className={styles.brandMark} aria-hidden="true">
            C
          </span>
          CareerConnect
        </Link>

        <nav className={styles.desktopLinks} aria-label="Main navigation">
          <a href="#job-seekers">For job seekers</a>
          <a href="#recruiters">For recruiters</a>
          <a href="#how-it-works">How it works</a>
          <Link href="/auth/login" className={styles.login}>
            Log in
          </Link>
          <Link href="/auth/signup" className={styles.signup}>
            Sign up
          </Link>
        </nav>

        <button
          ref={menuButtonRef}
          type="button"
          className={styles.menuButton}
          aria-expanded={menuOpen}
          aria-controls="home-mobile-navigation"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? (
            <X size={22} aria-hidden="true" />
          ) : (
            <Menu size={22} aria-hidden="true" />
          )}
        </button>

        <nav
          id="home-mobile-navigation"
          className={styles.mobileLinks}
          aria-label="Mobile navigation"
          hidden={!menuOpen}
        >
          <a href="#job-seekers" onClick={closeMenu}>
            For job seekers
          </a>
          <a href="#recruiters" onClick={closeMenu}>
            For recruiters
          </a>
          <a href="#how-it-works" onClick={closeMenu}>
            How it works
          </a>
          <Link href="/auth/login" onClick={closeMenu}>
            Log in
          </Link>
          <Link href="/auth/signup" className={styles.signup} onClick={closeMenu}>
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  );
}
