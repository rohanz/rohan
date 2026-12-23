import { describe, expect, it } from 'vitest';
import { blueprintEntryFor, blueprintPathFor, defaultPathFor, galleryEntryFor, galleryPathFor, transitPathFor } from './theme-paths';

describe('theme route mapping', () => {
  it.each([
    ['/', '/transit'],
    ['/music', '/transit/music'],
    ['/projects', '/transit/projects'],
    ['/projects/careersphere', '/transit/projects/careersphere'],
    ['/about/', '/transit/about'],
    ['/blueprint', '/transit'],
    ['/blueprint/projects/careersphere', '/transit/projects/careersphere'],
  ])('maps default %s to transit %s', (from, to) => {
    expect(transitPathFor(from)).toBe(to);
  });

  it.each([
    ['/transit', '/'],
    ['/transit/music', '/music'],
    ['/transit/projects', '/projects'],
    ['/transit/projects/careersphere', '/projects/careersphere'],
    ['/transit/about/', '/about'],
    ['/blueprint', '/'],
    ['/blueprint/projects/careersphere', '/projects/careersphere'],
  ])('maps transit %s to default %s', (from, to) => {
    expect(defaultPathFor(from)).toBe(to);
  });

  it.each([
    ['/', '/blueprint'],
    ['/music', '/blueprint/music'],
    ['/projects/careersphere', '/blueprint/projects/careersphere'],
    ['/transit', '/blueprint'],
    ['/transit/about/', '/blueprint/about'],
    ['/blueprint/projects', '/blueprint/projects'],
  ])('maps %s to blueprint %s', (from, to) => {
    expect(blueprintPathFor(from)).toBe(to);
  });

  it.each([
    ['/', '/blueprint/?p=%2Fblueprint'],
    ['/music', '/blueprint/?p=%2Fblueprint%2Fmusic'],
    ['/transit/projects/careersphere', '/blueprint/?p=%2Fblueprint%2Fprojects%2Fcareersphere'],
  ])('entry link for %s targets the SPA directly (%s)', (from, to) => {
    expect(blueprintEntryFor(from)).toBe(to);
  });
});

describe('legacy Swiss route normalization', () => {
  it.each([
    ['/swiss', '/'],
    ['/swiss/projects/careersphere', '/projects/careersphere'],
  ])('maps swiss %s to default %s', (from, to) => {
    expect(defaultPathFor(from)).toBe(to);
  });

  it('strips the swiss prefix for transit and blueprint', () => {
    expect(transitPathFor('/swiss/music')).toBe('/transit/music');
    expect(blueprintPathFor('/swiss/about')).toBe('/blueprint/about');
    expect(blueprintEntryFor('/swiss')).toBe('/blueprint/?p=%2Fblueprint');
  });
});

describe('gallery route mapping', () => {
  it.each([
    ['/', '/gallery'],
    ['/music', '/gallery/music'],
    ['/projects', '/gallery/projects'],
    ['/projects/careersphere/', '/gallery/projects/careersphere'],
    ['/transit/about', '/gallery/about'],
    ['/blueprint/projects/careersphere', '/gallery/projects/careersphere'],
    ['/gallery/music', '/gallery/music'],
    ['/swiss/projects', '/gallery/projects'],
  ])('maps %s to gallery %s', (from, to) => {
    expect(galleryPathFor(from)).toBe(to);
  });

  it.each([
    ['/gallery', '/'],
    ['/gallery/', '/'],
    ['/gallery/music', '/music'],
    ['/gallery/projects/careersphere', '/projects/careersphere'],
    ['/gallery/about/', '/about'],
  ])('maps gallery %s to default %s', (from, to) => {
    expect(defaultPathFor(from)).toBe(to);
  });

  it('maps gallery paths to transit and blueprint', () => {
    expect(transitPathFor('/gallery')).toBe('/transit');
    expect(transitPathFor('/gallery/projects/careersphere')).toBe('/transit/projects/careersphere');
    expect(blueprintPathFor('/gallery/about')).toBe('/blueprint/about');
    expect(blueprintEntryFor('/gallery/music')).toBe('/blueprint/?p=%2Fblueprint%2Fmusic');
  });

  it.each([
    ['/', '/gallery/'],
    ['/projects/careersphere/', '/gallery/projects/careersphere/'],
    ['/transit/music', '/gallery/music/'],
    ['/blueprint/about', '/gallery/about/'],
    ['/gallery/projects', '/gallery/projects/'],
  ])('links %s to the slashed gallery page %s', (from, to) => {
    expect(galleryEntryFor(from)).toBe(to);
  });

  it('only strips a whole gallery segment', () => {
    expect(defaultPathFor('/gallery-old/x')).toBe('/gallery-old/x');
    expect(galleryPathFor('/galleryx')).toBe('/gallery/galleryx');
  });
});
