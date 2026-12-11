import { Download, ExternalLink, Film, Play, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { type SavedVideoRecord } from '../lib/savedVideos';

interface ARGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedVideos: SavedVideoRecord[];
  onSelectVideo: (canonicalUrl: string) => void;
}

export function ARGalleryModal({
  isOpen,
  onClose,
  savedVideos,
  onSelectVideo,
}: ARGalleryModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const activeVideo = savedVideos[selectedIndex] ?? savedVideos[0] ?? null;

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 600;

    // Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07090e);
    scene.fog = new THREE.FogExp2(0x07090e, 0.035);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
    camera.position.set(0, 0, 7);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const pointLight = new THREE.PointLight(0xef4444, 3, 20);
    pointLight.position.set(0, 3, 4);
    scene.add(pointLight);

    const blueLight = new THREE.PointLight(0x3b82f6, 2, 20);
    blueLight.position.set(-4, -2, 2);
    scene.add(blueLight);

    // Particle Field (Stars / Spatial Dust)
    const particleCount = 400;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount * 3; i += 3) {
      particlePositions[i] = (Math.random() - 0.5) * 25;
      particlePositions[i + 1] = (Math.random() - 0.5) * 25;
      particlePositions[i + 2] = (Math.random() - 0.5) * 25;
    }
    particleGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(particlePositions, 3)
    );
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x94a3b8,
      size: 0.06,
      transparent: true,
      opacity: 0.7,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // Create 3D Cards Group for saved videos
    const cardsGroup = new THREE.Group();
    scene.add(cardsGroup);

    const videoList = savedVideos.length > 0 ? savedVideos : [
      {
        videoId: 'dQw4w9WgXcQ',
        title: 'Welcome to ClipVault AR Spatial Gallery',
        channelName: 'ClipVault 3D Studio',
        thumbnailUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        createdAtMs: Date.now(),
        ownerId: 'local',
      },
    ];

    const cardMeshes: THREE.Mesh[] = [];
    const radius = 4.2;
    const totalCards = videoList.length;

    videoList.forEach((item, index) => {
      const angle = (index / totalCards) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius - 2;

      // Card Geometry (16:9 aspect ratio)
      const geometry = new THREE.PlaneGeometry(3.2, 1.8, 16, 16);
      
      // Canvas texture for card title + thumbnail
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 288;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, 512, 288);

        ctx.fillStyle = '#ef4444';
        ctx.fillRect(0, 0, 512, 8);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(item.title.slice(0, 36) + (item.title.length > 36 ? '...' : ''), 32, 64);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '18px sans-serif';
        ctx.fillText(item.channelName, 32, 104);

        ctx.fillStyle = '#1f2937';
        ctx.fillRect(32, 130, 448, 120);

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 16px monospace';
        ctx.fillText(`ID: ${item.videoId}`, 48, 170);

        ctx.fillStyle = '#38bdf8';
        ctx.fillText('CLICK TO SELECT 3D HOLOGRAPHIC CARD', 48, 210);
      }

      const texture = new THREE.CanvasTexture(canvas);
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.3,
        metalness: 0.2,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, 0, z);
      mesh.lookAt(0, 0, 0);
      mesh.userData = { index, videoId: item.videoId };
      cardsGroup.add(mesh);
      cardMeshes.push(mesh);
    });

    // Raycaster for clicking 3D cards
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handlePointerDown = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(cardMeshes);

      if (intersects.length > 0) {
        const clickedMesh = intersects[0].object as THREE.Mesh;
        const idx = clickedMesh.userData.index as number;
        if (typeof idx === 'number') {
          setSelectedIndex(idx);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    // Animation loop
    let animationFrameId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      const elapsedTime = clock.getElapsedTime();

      // Slow idle rotation of cards group
      cardsGroup.rotation.y = elapsedTime * 0.15;

      // Floating particles rotation
      particles.rotation.y = elapsedTime * 0.05;

      // Hover floating effect on individual cards
      cardMeshes.forEach((mesh, i) => {
        const offset = i * 0.5;
        mesh.position.y = Math.sin(elapsedTime * 1.5 + offset) * 0.15;
      });

      renderer.render(scene, camera);
      animationFrameId = requestAnimationFrame(animate);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      cancelAnimationFrame(animationFrameId);
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [isOpen, savedVideos]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ar-gallery-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[85vh] rounded-2xl bg-[#0B0F17] border border-[#263147] overflow-hidden flex flex-col shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="px-6 py-4 border-b border-[#1E2636] flex items-center justify-between bg-[#111827]/90 z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#161E2E] border border-[#263147] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#EF4444]" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="ar-gallery-title"
                className="font-display text-lg font-bold text-white flex items-center gap-2"
              >
                <span>ClipVault AR Spatial 3D Gallery</span>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#DC2626]/20 border border-[#DC2626]/50 text-[#FCA5A5]">
                  Immersive 3D
                </span>
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Interactive 3D holographic carousel of your saved videos and archives
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AR gallery"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Three.js Canvas Container */}
        <div ref={containerRef} className="flex-1 w-full relative cursor-grab active:cursor-grabbing">
          {/* Bottom Floating Card Inspection Inspector */}
          {activeVideo && (
            <div className="absolute bottom-6 left-6 right-6 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#111827]/90 border border-[#263147] backdrop-blur-md shadow-xl">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-24 aspect-video rounded-lg overflow-hidden bg-[#0B0F17] border border-[#232D3F] shrink-0">
                  <img
                    src={activeVideo.thumbnailUrl}
                    alt={activeVideo.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-[#EF4444] font-mono font-semibold">
                    Holographic Card #{selectedIndex + 1} of {savedVideos.length > 0 ? savedVideos.length : 1}
                  </p>
                  <p className="text-sm font-semibold text-white truncate">
                    {activeVideo.title}
                  </p>
                  <p className="text-xs text-[#94A3B8] truncate">
                    {activeVideo.channelName} · <code className="font-mono text-[#CBD5E1]">{activeVideo.videoId}</code>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onSelectVideo(activeVideo.canonicalUrl);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 cursor-pointer shadow-lg shadow-[#DC2626]/20"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Load in Downloader</span>
                </button>

                <a
                  href={activeVideo.canonicalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center p-2.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150"
                  aria-label="Open on YouTube"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 bg-[#0E1420] border-t border-[#1E2636] flex items-center justify-between text-xs text-[#64748B]">
          <span>Click any floating 3D card in the spatial carousel to inspect or load.</span>
          <span>ClipVault AR Engine v3.5</span>
        </div>
      </div>
    </div>
  );
}
