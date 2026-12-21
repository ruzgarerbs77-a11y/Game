// npc-blood.js — NPC AI, raycast isabet ve kan parçacıkları

import * as THREE from 'three';

export class NPCBloodSystem {
  constructor(scene, camera, collision) {
    this.scene = scene;
    this.camera = camera;
    this.collision = collision;

    this.npcs = [];
    this.bloodParticles = [];
    this.group = new THREE.Group();
    this.bloodGroup = new THREE.Group();
    this.scene.add(this.group);
    this.scene.add(this.bloodGroup);

    this.bloodGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.bloodMat = new THREE.MeshBasicMaterial({ color: 0xb80000 });
  }

  spawnDefaults(origin = new THREE.Vector3(0, 0, -10)) {
    const offsets = [
      new THREE.Vector3(-4, 0, -8),
      new THREE.Vector3(4, 0, -10),
      new THREE.Vector3(0, 0, -14)
    ];
    offsets.forEach((off, idx) => {
      const pos = origin.clone().add(off);
      this.spawnNPC(pos, idx);
    });
  }

  spawnNPC(pos, index = 0) {
    const root = new THREE.Group();
    root.position.set(pos.x, pos.y, pos.z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.3, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.7 })
    );
    body.position.y = 0.9;
    body.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.45, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xd9a07a, roughness: 0.6 })
    );
    head.position.y = 1.82;

    root.add(body, head);
    root.userData.npcIndex = index;
    body.userData.npcIndex = index;
    head.userData.npcIndex = index;

    this.group.add(root);
    this.npcs.push({
      id: index,
      root,
      hp: 100,
      alive: true,
      respawnAt: 0,
      speed: 1.8 + (index % 2) * 0.5,
      dir: index % 2 === 0 ? 1 : -1,
      origin: pos.clone(),
      hitFlash: 0
    });
  }

  spawnBlood(hitPoint, dir, count = 12) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.bloodGeo, this.bloodMat);
      mesh.position.copy(hitPoint);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 3.5 + dir.x * 1.5,
        Math.random() * 2.8 + 0.6,
        (Math.random() - 0.5) * 3.5 + dir.z * 1.5
      );
      this.bloodGroup.add(mesh);
      this.bloodParticles.push({ mesh, vel, life: 0.45 + Math.random() * 0.35 });
    }
  }

  checkShot(damage = 25, onKill = null, onHit = null) {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    raycaster.far = 65;

    const meshes = [];
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      npc.root.traverse(o => {
        if (o.isMesh) {
          o.userData.npcRef = npc;
          meshes.push(o);
        }
      });
    }

    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return false;

    const hit = hits[0];
    const npc = hit.object.userData.npcRef;
    if (!npc || !npc.alive) return false;

    npc.hp -= damage;
    npc.hitFlash = 0.12;
    this.spawnBlood(hit.point, raycaster.ray.direction, 14);
    if (onHit) onHit(npc);

    if (npc.hp <= 0) {
      npc.alive = false;
      npc.root.visible = false;
      npc.respawnAt = performance.now() + 5000;
      this.spawnBlood(hit.point, raycaster.ray.direction, 24);
      if (onKill) onKill(npc);
    }
    return true;
  }

  update(dt, playerPos, onPlayerDamage = null) {
    const now = performance.now();

    for (const npc of this.npcs) {
      if (!npc.alive) {
        if (now >= npc.respawnAt) {
          npc.hp = 100;
          npc.alive = true;
          npc.root.position.copy(npc.origin);
          npc.root.visible = true;
        }
        continue;
      }

      if (npc.hitFlash > 0) {
        npc.hitFlash = Math.max(0, npc.hitFlash - dt);
        npc.root.scale.setScalar(1.06);
      } else {
        npc.root.scale.setScalar(1.0);
      }

      // Oyuncuya doğru yavaş ilerleme / devriye
      const toPlayer = new THREE.Vector3(
        playerPos.x - npc.root.position.x,
        0,
        playerPos.z - npc.root.position.z
      );
      const dist = toPlayer.length();
      if (dist > 2.2 && dist < 26) {
        toPlayer.normalize();
        npc.root.position.x += toPlayer.x * npc.speed * dt;
        npc.root.position.z += toPlayer.z * npc.speed * dt;
        npc.root.lookAt(playerPos.x, npc.root.position.y, playerPos.z);
      } else if (dist <= 2.2 && onPlayerDamage && Math.random() < dt * 0.8) {
        onPlayerDamage(8);
      }
    }

    for (let i = this.bloodParticles.length - 1; i >= 0; i--) {
      const p = this.bloodParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.bloodGroup.remove(p.mesh);
        this.bloodParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.05) {
        p.mesh.position.y = 0.05;
        p.vel.y *= -0.35;
      }
    }
  }
}
