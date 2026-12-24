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
  <div class="hero-copy">
    <div class="hero-me">
      <img src="{{ base_path }}/images/latu.webp" alt="{{ site.author.name }}" width="520" height="520">
      <div>
        <h1>{{ site.author.name }}</h1>
        <p class="hero-role">Junior Research Fellow<br>{{ site.author.employer }}<br>Theoretical condensed matter physics</p>
      </div>
    </div>
    <blockquote class="hero-quote">
      <p>&ldquo;My innocence is my revolution&rdquo;</p>
    </blockquote>
  </div>
</section>

<section class="home-section research" id="research">
  <div class="section-heading">
    <h2>What I work on</h2>
    <p>Quantum mechanics has always fascinated me, particularly the way a few fundamental principles can give rise to a remarkably rich variety of physical phenomena. I am drawn to understanding how these principles manifest in different physical systems and lead to unexpected behaviour. During my MSc in Physics at IIT Guwahati, this fascination led me towards topology in quantum systems, particularly how their properties can change when they are driven in time or coupled to their surroundings.</p>
    <p>My earlier work explored several aspects of nonequilibrium quantum matter: how periodic driving can create topological phases that have no equilibrium counterpart, how non-Hermitian dynamics can lead to unusual accumulation of states at system boundaries, and how driving can produce nonreciprocal responses in superconductors.</p>
    <p>At IISER Thiruvananthapuram, my research continues to explore quantum matter away from equilibrium. One direction concerns periodically driven topological systems, where I study how disorder and its spatial correlations shape the quasienergy spectrum, entanglement and Majorana boundary modes. I am also interested in the quantum geometry of energy bands and how it influences the dynamics and spreading of quantum states in the presence of fields. More broadly, I am drawn to the interplay between topology, quantum geometry, disorder, entanglement and open quantum systems.</p>
    <p>Across these different directions, I find myself returning to the same question: how do simple ingredients, when brought together, give rise to unexpected forms of behaviour?</p>
  </div>
  <figure class="atom" hidden>
    <canvas role="img" aria-label="A hydrogen atom driven by light from one orbital to the next, drawn as thousands of flowing dots."></canvas>
  </figure>
</section>

<section class="home-section" id="notes-preview">
  <div class="section-heading">
    <h2><a href="{{ base_path }}/notes/">Personal Notes</a></h2>
  </div>
  {% include notes-bloch.html %}
</section>
