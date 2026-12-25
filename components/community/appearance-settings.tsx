"use client";
import React, { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Sun, Moon, Monitor, Palette } from "lucide-react";
import { SectionHeader, settingsCard } from "@/components/account/settings-section";
import { themeChoice, themeOptions } from "@/lib/theme-setting";
import { applyColour, colourChoice, colourOptions, colourStorageKey, defaultColour, readColour, type ColourChoice } from "@/lib/colour-theme";
import { applyEffects, defaultEffects, effectsChoice, effectsOptions, effectsStorageKey, readEffects, type EffectsChoice } from "@/lib/effects-setting";

const icons = { light: Sun, dark: Moon, system: Monitor };
export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const value = mounted ? themeChoice(theme) : "light";
  const [colour, setColour] = useState<ColourChoice>(defaultColour);
  const [effects, setEffects] = useState<EffectsChoice>(defaultEffects);
  useEffect(() => {
    setColour(readColour(window.localStorage));
    setEffects(readEffects(window.localStorage));
    // Another tab changed one, so this one follows.
    const follow = (event: StorageEvent) => {
      if (event.key === colourStorageKey) {
        const next = colourChoice(event.newValue);
        document.documentElement.setAttribute("data-colour", next);
        setColour(next);
      } else if (event.key === effectsStorageKey) {
        const next = effectsChoice(event.newValue);
        document.documentElement.setAttribute("data-effects", next);
        setEffects(next);
      }
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);
  const pickColour = (next: ColourChoice) => { setColour(next); applyColour(next, document.documentElement, window.localStorage); };
  return <section id="appearance-settings" aria-labelledby="appearance-heading" className={settingsCard}>
    <SectionHeader id="appearance-heading" title="Appearance" icon={Palette} tone="device" description="Choose how Physcratic looks on this device." />
    <fieldset><legend className="float-left mb-2 w-full text-sm font-medium">Theme</legend><div className="clear-left grid gap-2 sm:grid-cols-3">{themeOptions.map(option => {
      const Icon = icons[option.value];
      return <label key={option.value} className={`flex min-h-20 cursor-pointer items-center gap-2 rounded-xl border p-4 ${value === option.value ? "border-foreground bg-muted ring-1 ring-foreground" : "hover:bg-muted/50"}`}>
        <input type="radio" name="theme" value={option.value} checked={value === option.value} onChange={() => setTheme(option.value)} className="size-5 shrink-0 accent-[hsl(var(--foreground))]" />
        <Icon aria-hidden="true" className="size-4" /><span className={`text-sm ${value === option.value ? "font-semibold" : "font-medium"}`}>{option.label}</span>
      </label>;
    })}</div></fieldset>
    {/* onClick too, because picking the colour that already shows as the default is a choice and is kept, and a checked radio sends no change. */}
    <fieldset><legend className="float-left mb-2 w-full text-sm font-medium">Colour</legend><div className="clear-left grid gap-2 sm:grid-cols-3">{colourOptions.map(option => (
      <label key={option.value} className={`flex min-h-20 cursor-pointer items-center gap-2 rounded-xl border p-4 ${colour === option.value ? "border-foreground bg-muted ring-1 ring-foreground" : "hover:bg-muted/50"}`}>
        <input type="radio" name="colour" value={option.value} checked={colour === option.value} onChange={() => pickColour(option.value)} onClick={() => pickColour(option.value)} className="size-5 shrink-0 accent-[hsl(var(--foreground))]" />
        <span className={`text-sm ${colour === option.value ? "font-semibold" : "font-medium"}`}>{option.label}</span>
        {/* The preview carries its own data-colour, so it shows its own theme in the current Light or Dark. */}
        <span aria-hidden="true" data-colour={option.value} className="ml-auto flex items-center gap-1.5 rounded-md border bg-background p-1.5">
          <span className="rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">Button</span>
          <span className="size-3 rounded-full bg-progress" /><span className="size-3 rounded-full bg-success" />
        </span>
      </label>
    ))}</div></fieldset>
    <fieldset><legend className="float-left mb-1 w-full text-sm font-medium">Effects</legend><p id="effects-hint" className="clear-left mb-2 text-sm text-muted-foreground">Soft glow on the tour and solved parts. The Christmas colour adds falling snow and twinkling lights on a few pages and a short burst of snow for a correct answer. Off keeps the decorations still, and so does reduced motion.</p><div className="grid gap-2 sm:grid-cols-2">{effectsOptions.map(option => (
      <label key={option.value} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border p-4 ${effects === option.value ? "border-foreground bg-muted ring-1 ring-foreground" : "hover:bg-muted/50"}`}>
        <input type="radio" name="effects" value={option.value} aria-describedby="effects-hint" checked={effects === option.value} onChange={() => { setEffects(option.value); applyEffects(option.value, document.documentElement, window.localStorage); }} className="size-5 shrink-0 accent-[hsl(var(--foreground))]" />
        <span className={`text-sm ${effects === option.value ? "font-semibold" : "font-medium"}`}>{option.label}</span>
      </label>
    ))}</div></fieldset>
  </section>;
}
