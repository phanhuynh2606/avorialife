import { describe, expect, it } from "vitest";
import { pickRoom } from "../src/interior/gateway";

const sizes = (m: Record<number, number>) => (room: number) => m[room] ?? 0;

describe("pickRoom", () => {
  it("chưa ai thì vào tầng 1", () => expect(pickRoom(40, 3, sizes({}))).toBe(1));
  it("vào tầng đông nhất còn chỗ", () => expect(pickRoom(40, 3, sizes({ 1: 40, 2: 12, 3: 30 }))).toBe(3));
  it("tầng đầy thì lên tầng trống số nhỏ nhất", () => expect(pickRoom(40, 3, sizes({ 1: 40, 3: 40 }))).toBe(2));
  it("cả 3 tầng đầy thì báo kín (0)", () => expect(pickRoom(40, 3, sizes({ 1: 40, 2: 40, 3: 40 }))).toBe(0));
});
