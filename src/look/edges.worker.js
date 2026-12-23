// Finds the edges of a large mesh away from the page, so that the picture never stops for it.
import { BufferAttribute, BufferGeometry, EdgesGeometry } from '../../vendor/three/three.core.js';

self.onmessage = ({ data: { id, points, faces, angle } }) => {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3));
  if (faces) geometry.setIndex(new BufferAttribute(faces, 1));
  const edges = new EdgesGeometry(geometry, angle).attributes.position?.array || new Float32Array();
  self.postMessage({ id, edges }, [edges.buffer]);
};
