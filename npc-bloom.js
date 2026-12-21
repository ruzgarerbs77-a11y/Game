// npc-bloom.js — NPC + kan + toplu spawn

import * as THREE from 'three';

export class NPCSystem {
  constructor(scene, camera, collision, weapons) {
    this.scene = scene;
    this.camera = camera;
    this.collision = collision;
    this.weapons = weapons;

    this.npcs = [];
    this.bloodParticles = [];
    this.bloodGroup = new THREE.Group();
    this.scene.add(this.bloodGroup);

    this.spawnTimer = 0;
    this.maxNPCs = 20;      // ✅ telefonla daha fazla çağırabilmek için artırıldı
    this.score = 0;

    this.bloodGeo = new THREE.SphereGeometry(0.035, 4, 4);
  }

  createNPC(position) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8b3a2a, roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.55, 4, 8), bodyMat);
    body.position.y = 0.6;
    group.add(body);

    const headMat = new THREE.MeshStandardMaterial({ color: 0xc9a27a, roughness: 0.9 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), headMat);
    head.position.y = 1.15;
    group.add(head);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.9 });
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), legMat);
    legL.position.set(-0.1, 0.28, 0);
    group.add(legL);
    const legR = legL.clone();
    legR.position.x = 0.1;
    group.add(legR);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.1), bodyMat);
    armL.position.set(-0.28, 0.7, 0);
    group.add(armL);
    const armR = armL.clone();
    armR.position.x = 0.28;
    group.add(armR);

    group.position.copy(position);
    group.position.y = 0;

    const npc = {
      object: group,
      hp: 100,
      maxHp: 100,
      speed: 1.4 + Math.random() * 0.8,
      attackCooldown: 0,
      dead: false,
      deathTimer: 0,
      body, head, legL, legR, armL, armR,
      walkPhase: Math.random() * Math.PI * 2
    };

    group.userData.npc = npc;
    group.traverse(o => { if (o.isMesh) o.userData.npc = npc; });

    this.scene.add(group);
    this.npcs.push(npc);
    return npc;
  }

  spawnWave(playerPos, count = 1) {
    for (let i = 0; i < count; i++) {
      const alive = this.npcs.filter(n => !n.dead).length;
      if (alive >= this.maxNPCs) break;

      const angle = Math.random() * Math.PI * 2;
      const dist = 12 + Math.random() * 10;
      const pos = new THREE.Vector3(
        playerPos.x + Math.cos(angle) * dist,
        0,
        playerPos.z + Math.sin(angle) * dist
      );
      this.createNPC(pos);
    }
  }

  // ✅ Telefondan çağırma: istediğin kadar
  spawnCount(count, playerPos) {
    const currentAlive = this.npcs.filter(n => !n.dead).length;
    const target = Math.min(this.maxNPCs, currentAlive + count);
    this.maxNPCs = Math.max(this.maxNPCs, target);
    this.spawnWave(playerPos, count);
  }

  spawnBlood(pos, direction) {
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xaa0000,
        transparent: true,
        opacity: 0.95
      });
      const drop = new THREE.Mesh(this.bloodGeo, mat);
      drop.position.copy(pos);

      const vel = new THREE.Vector3(
        direction.x * 2 + (Math.random() - 0.5) * 2,
        Math.random() * 2.5 + 0.5,
        direction.z * 2 + (Math.random() - 0.5) * 2
      );

      this.bloodGroup.add(drop);
      this.bloodParticles.push({
        mesh: drop,
        vel,
        life: 0.7 + Math.random() * 0.4,
        maxLife: 1.0
      });
    }
  }

  onPlayerShoot(camera) {
    const raycaster = new THREE.Raycaster();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    raycaster.set(camera.getWorldPosition(new THREE.Vector3()), dir);
    raycaster.far = 100;

    const targets = this.npcs.filter(n => !n.dead).map(n => n.object);
    const hits = raycaster.intersectObjects(targets, true);

    if (hits.length > 0) {
      const hit = hits[0];
      const npc = hit.object.userData.npc || (hit.object.parent && hit.object.parent.userData.npc);
      if (npc && !npc.dead) {
        const dmg = this.weapons && this.weapons.getCurrent()
          ? this.weapons.getCurrent().cfg.damage
          : 25;
        this.damageNPC(npc, dmg, hit.point, dir);
      }
    }
  }

  damageNPC(npc, amount, hitPoint, direction) {
    npc.hp -= amount;
    this.spawnBlood(hitPoint || npc.object.position.clone().setY(0.9), direction || new THREE.Vector3(0, 0, -1));

    if (npc.body && npc.body.material) {
      const orig = npc.body.material.color.getHex();
      npc.body.material.color.setHex(0xff4444);
      setTimeout(() => {
        if (npc.body && npc.body.material) npc.body.material.color.setHex(orig);
      }, 80);
    }

    if (npc.hp <= 0 && !npc.dead) {
      npc.dead = true;
      npc.deathTimer = 1.2;
      this.score += 1;
      if (window.__fpsUI && window.__fpsUI.updateScore) {
        window.__fpsUI.updateScore(this.score);
      } else {
        window.__score = (window.__score || 0) + 1;
      }
    }
  }

  update(dt, playerPos) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);

    // Otomatik spawn (telefondan kapatılabilir)
    if (this.autoSpawn !== false) {
      this.spawnTimer -= safeDt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 2.5 + Math.random() * 2;
        if (this.npcs.filter(n => !n.dead).length < 6) {
          this.spawnWave(playerPos, 1);
        }
      }
    }

    for (let i = this.bloodParticles.length - 1; i >= 0; i--) {
      const p = this.bloodParticles[i];
      p.life -= safeDt;
      if (p.life <= 0) {
        this.bloodGroup.remove(p.mesh);
        p.mesh.material.dispose();
        this.bloodParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.8 * safeDt;
      p.mesh.position.addScaledVector(p.vel, safeDt);
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      const s = 0.5 + (p.life / p.maxLife) * 0.8;
      p.mesh.scale.setScalar(s);
    }

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      const obj = npc.object;

      if (npc.dead) {
        npc.deathTimer -= safeDt;
        obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, Math.PI / 2, safeDt * 6);
        obj.position.y = THREE.MathUtils.lerp(obj.position.y, -0.2, safeDt * 6);
        if (npc.deathTimer <= 0) {
          this.scene.remove(obj);
          this.npcs.splice(i, 1);
        }
        continue;
      }

      const dx = playerPos.x - obj.position.x;
      const dz = playerPos.z - obj.position.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 1.6) {
        const nx = dx / dist;
        const nz = dz / dist;
        obj.position.x += nx * npc.speed * safeDt;
        obj.position.z += nz * npc.speed * safeDt;
        obj.rotation.y = Math.atan2(dx, dz);

        npc.walkPhase += safeDt * 8 * npc.speed;
        const swing = Math.sin(npc.walkPhase) * 0.5;
        if (npc.legL) npc.legL.rotation.x = swing;
        if (npc.legR) npc.legR.rotation.x = -swing;
        if (npc.armL) npc.armL.rotation.x = -swing * 0.6;
        if (npc.armR) npc.armR.rotation.x = swing * 0.6;
        obj.position.y = Math.abs(Math.sin(npc.walkPhase)) * 0.04;
      } else {
        npc.attackCooldown -= safeDt;
        if (npc.attackCooldown <= 0) {
          npc.attackCooldown = 1.2;
          if (window.__fpsUI && window.__fpsUI.damagePlayer) {
            window.__fpsUI.damagePlayer(8);
          }
        }
        obj.rotation.y = Math.atan2(dx, dz);
      }
    }
  }
}
