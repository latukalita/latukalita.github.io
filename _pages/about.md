---
layout: home
permalink: /
title: "Latu Kalita"
redirect_from:
  - /about/
  - /about.html
---

{% include base_path %}

<section class="hero-section hero-home">
  <div class="hero-grid">
    <div class="hero-copy">
      <div class="section-label"><span>Welcome</span></div>
      <h1>{{ site.author.name }}</h1>
      <p class="intro-text">
        I'm a Junior Research Fellow at {{ site.author.employer }}, working on theoretical condensed matter
        physics — the interplay of topology, dissipation, and non-equilibrium dynamics. I'm particularly drawn
        to non-Hermitian physics, Floquet engineering, and entanglement structure in topological phases.
      </p>
      <div class="button-row">
        <a href="{{ base_path }}/publications/" class="btn">Publications</a>
        <a href="{{ base_path }}/notes/" class="btn">Notes</a>
        <a href="{{ base_path }}/cv/" class="btn">CV</a>
        <a href="{{ base_path }}/contact/" class="btn">Contact</a>
      </div>
    </div>
    <div class="hero-frame">
      <div class="hero-clip"><img class="hero-portrait" src="{{ site.author.avatar | prepend: '/images/' | prepend: base_path }}" alt="{{ site.author.name }}"></div>
      <svg viewBox="0 0 200 224" aria-hidden="true">
        <path class="cell-line" d="M100 6 192 59 192 165 100 218 8 165 8 59Z"/>
        <path class="cell-wave" pathLength="100" d="M100 6 192 59 192 165 100 218 8 165 8 59Z"/>
      </svg>
    </div>
  </div>
</section>

<section class="home-section" id="research">
  <div class="section-heading">
    <div class="section-label"><span>Research</span></div>
    <h2>What I work on</h2>
    <p>
      My work spans Floquet engineering of higher- and hybrid-order topological phases, non-Bloch band theory and
      the non-Hermitian skin effect, and the entanglement structure of driven, disordered, and monitored fermionic
      systems. I'm extending this towards measurement-induced transitions in Majorana circuits, open quantum
      systems, and field-theoretic descriptions of topological criticality.
    </p>
  </div>
</section>

<section class="home-section" id="notes-preview">
  <div class="section-heading">
    <div class="section-label"><span>Notes</span></div>
    <h2><a href="{{ base_path }}/notes/">Personal Notes</a></h2>
    <p>Click a cell to read.</p>
  </div>
  {% include notes-cells.html %}
</section>

<p class="background-note">
  In the background: waves at the edges of a topological crystal (Haldane model), calculated live. Click an empty
  place to take some atoms away.
</p>
