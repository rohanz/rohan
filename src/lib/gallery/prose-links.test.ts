import { describe, expect, it } from 'vitest';
import { galleryPages, galleryProseLinks } from './prose-links';

const pages = galleryPages(['bqst', 'quantlab-analyst']);

describe('galleryProseLinks', () => {
  it('points a link to another write-up at its gallery page (with the trailing slash Pages would redirect to), keeping attributes, query and fragment', () => {
    expect(galleryProseLinks('<a class="x" href="/projects/bqst#cream">BQST</a>', pages))
      .toBe('<a class="x" href="/gallery/projects/bqst/#cream">BQST</a>');
    expect(galleryProseLinks('<a href="/projects/quantlab-analyst/?a=1">x</a>', pages))
      .toBe('<a href="/gallery/projects/quantlab-analyst/?a=1">x</a>');
    expect(galleryProseLinks('<a href="/">home</a> <a href="/music">m</a>', pages))
      .toBe('<a href="/gallery/">home</a> <a href="/gallery/music/">m</a>');
  });

  it('gives a same-site link with no gallery page a full page load, and leaves its URL', () => {
    expect(galleryProseLinks('<a href="/downloads/bqst/manual.pdf" download>pdf</a>', pages))
      .toBe('<a data-astro-reload href="/downloads/bqst/manual.pdf" download>pdf</a>');
    expect(galleryProseLinks('<a href="/projects/gone">x</a>', pages)).toBe('<a data-astro-reload href="/projects/gone">x</a>');
    // another theme on purpose stays that theme
    expect(galleryProseLinks('<a href="/transit/projects/bqst">t</a>', pages)).toBe('<a data-astro-reload href="/transit/projects/bqst">t</a>');
    expect(galleryProseLinks('<a data-astro-reload href="/x.pdf">x</a>', pages)).toBe('<a data-astro-reload href="/x.pdf">x</a>');
  });

  it('leaves gallery, in-page and other sites\' links alone', () => {
    for (const html of ['<a href="/gallery/projects/bqst">a</a>', '<a href="#top">b</a>', '<a href="https://example.com/projects/bqst">c</a>', '<a href="//cdn.example.com/x">d</a>', '<span data-href="/projects/bqst">e</span>']) {
      expect(galleryProseLinks(html, pages)).toBe(html);
    }
  });
});
