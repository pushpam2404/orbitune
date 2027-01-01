/** First visit: the galaxy fills in, in the order I found everything, while the camera pulls back. */
import { animate } from 'motion';
import { setCaption } from './ui/dock.js';
import { reducedMotion } from './ui/dom.js';

const SECONDS = 6.5;

export function playOpening({ bodies, flight, dock, canvas }) {
  if (reducedMotion() || sessionStorage.getItem('orbitune-opened')) {
    flight.overview(0.01);
    return;
  }
  sessionStorage.setItem('orbitune-opened', '1');
  const stops = Array.from({ length: 101 }, (_, i) => bodies.yearAt(i / 100));
  flight.startClose();
  flight.open(SECONDS);
  let done = false;
  const finish = () => {
    done = true;
    bodies.uniforms.uReveal.value = 1;
    dock.render();
  };
  const growth = animate(0, 1, {
    duration: SECONDS,
    ease: 'easeInOut',
    onUpdate: (t) => {
      if (done) { return; } // skipping ahead still sends one last update
      bodies.uniforms.uReveal.value = t;
      setCaption(stops[Math.round(t * 100)] || '2020', 'Everything I’ve pressed play on, in the order I found it.');
    },
    onComplete: finish
  });
  canvas.addEventListener('pointerdown', () => {
    if (done) { return; }
    growth.complete();
    flight.open(1.2);
  }, { once: true });
}
