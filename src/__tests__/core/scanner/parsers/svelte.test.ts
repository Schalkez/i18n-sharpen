import * as fs from "node:fs"
import * as path from "node:path"
/* eslint-disable @typescript-eslint/no-non-null-assertion */
import { describe, it, expect, vi } from "vitest"
import { I18nSharpenError } from "@/core/errors"
import { computeLineOffsets, offsetToLine } from "@/core/scanner/lines"
import * as resolveModule from "@/core/scanner/parsers/resolve"
import * as svelteParser from "@/core/scanner/parsers/svelte"

describe("Svelte Parser", () => {
  const cwd = process.cwd()
  const compPath = path.join(__dirname, "fixtures", "component.svelte")
  const compSrc = fs.readFileSync(compPath, "utf8")

  it("FW-02: extracts keys from module script, instance script, and template", async () => {
    const { result } = await svelteParser.parseSvelteFile(
      compSrc,
      compPath,
      ["t", "i18n.t"],
      ["i18nKey"],
      cwd
    )
    const keys = result.usedKeys.map((k) => k.key).sort()
    expect(keys).toEqual(["mod.init", "nav.home", "page.title"])
  })

  it("FW-04: offset for key in embedded instance <script> maps to correct line", async () => {
    const { result } = await svelteParser.parseSvelteFile(
      compSrc,
      compPath,
      ["t", "i18n.t"],
      ["i18nKey"],
      cwd
    )
    const pageKey = result.usedKeys.find((k) => k.key === "page.title")!
    expect(pageKey).toBeDefined()
    const offsets = computeLineOffsets(compSrc)
    expect(offsetToLine(offsets, pageKey.offset)).toBe(5)
  })

  it("should parse Svelte 4 files", async () => {
    const spy = vi
      .spyOn(svelteParser.svelteInternal, "readSvelteMajor")
      .mockReturnValue(4)
    const { result } = await svelteParser.parseSvelteFile(
      compSrc,
      compPath,
      ["t", "i18n.t"],
      ["i18nKey"],
      cwd
    )
    try {
      const keys = result.usedKeys.map((k) => k.key).sort()
      expect(keys).toEqual(["mod.init", "nav.home", "page.title"])
    } finally {
      spy.mockRestore()
    }
  })

  it("FW-05: missing compiler throws fatal I18nSharpenError", async () => {
    const spy = vi
      .spyOn(resolveModule, "loadWorkspaceDep")
      .mockImplementationOnce(() => {
        throw new I18nSharpenError({
          kind: "missing-dependency",
          packageName: "svelte",
          installCommand: "npm install -D svelte",
          message: "Cannot find module 'svelte/compiler'"
        })
      })
    try {
      await expect(
        svelteParser.parseSvelteFile(
          compSrc,
          compPath,
          ["t", "i18n.t"],
          ["i18nKey"],
          cwd
        )
      ).rejects.toThrowError(I18nSharpenError)
    } finally {
      spy.mockRestore()
    }
  })

  it("TEST-04: single-file syntax error yields FileParseError without throwing", async () => {
    const brokenSrc = `<script>const x = {</script>`
    const spy = vi
      .spyOn(resolveModule, "loadWorkspaceDep")
      .mockImplementationOnce(() => {
        return {
          parse: () => {
            throw new Error("Simulated parse error")
          }
        }
      })
    try {
      const { result, errors } = await svelteParser.parseSvelteFile(
        brokenSrc,
        "broken.svelte",
        ["t", "i18n.t"],
        ["i18nKey"],
        cwd
      )
      expect(result.usedKeys).toHaveLength(0)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors[0].file).toBe("broken.svelte")
    } finally {
      spy.mockRestore()
    }
  })

  it("Svelte 5: traverses {#if}/{:else}, {#each}, {#await}, {#snippet}, {@const}, and attribute expressions with matchObjects", async () => {
    const svelte5Src = `<script lang="ts">
  import * as t from "$lib/paraglide/messages"
  let cond = true
  let items = [1, 2]
  let promise = Promise.resolve("ok")
</script>

{#if cond}
  <p>{t.a()}</p>
{:else if t.cond()}
  <p>{t.a2()}</p>
{:else}
  <p>{t.b()}</p>
{/if}

{#each items as x}
  <span>{t.c()}</span>
{:else}
  <span>{t.c_empty()}</span>
{/each}

{#await promise}
  <span>{t.pending()}</span>
{:then _val}
  <span>{t.then_key()}</span>
{:catch _err}
  <span>{t.catch_key()}</span>
{/await}

{#snippet s()}
  {@const label = t.e()}
  <div title={t.f()}>{t.d()} {label}</div>
{/snippet}
`
    const { result, errors } = await svelteParser.parseSvelteFile(
      svelte5Src,
      "ModernSvelte5.svelte",
      ["t"],
      ["i18nKey"],
      cwd,
      [],
      ["t"]
    )
    expect(errors).toHaveLength(0)
    const keys = result.usedKeys.map((k) => k.key).sort()
    expect(keys).toEqual([
      "a",
      "a2",
      "b",
      "c",
      "c_empty",
      "catch_key",
      "cond",
      "d",
      "e",
      "f",
      "pending",
      "then_key"
    ])
    expect(result.dynamicCalls).toHaveLength(0)
  })
})
