import { test } from 'node:test';
import assert from 'node:assert';
import { deviceTier } from '../src/device-tier.js';

test('une télé est classée faible', () => {
  assert.equal(deviceTier({ tv: true, cores: 8, memory: 16 }), 'weak');
});

test('le rendu logiciel est classé faible', () => {
  assert.equal(deviceTier({ software: true, cores: 8 }), 'weak');
  assert.equal(deviceTier({ gpu: 'Google SwiftShader', cores: 8 }), 'weak');
  assert.equal(deviceTier({ gpu: 'llvmpipe (LLVM 15)', cores: 8 }), 'weak');
});

test('au plus 2 Go de mémoire donne faible', () => {
  assert.equal(deviceTier({ memory: 2, cores: 8 }), 'weak');
});

test('une texture maximale de 4096 ou moins donne faible', () => {
  assert.equal(deviceTier({ maxTextureSize: 4096, cores: 8 }), 'weak');
});

test('les GPU anciens sont faibles', () => {
  assert.equal(deviceTier({ gpu: 'Mali-G52 MC2', cores: 8 }), 'weak');
  assert.equal(deviceTier({ gpu: 'Mali-T760', cores: 8 }), 'weak');
  assert.equal(deviceTier({ gpu: 'Adreno (TM) 506', cores: 8 }), 'weak');
  assert.equal(deviceTier({ gpu: 'PowerVR GX6250', cores: 8 }), 'weak');
});

test('4 Go de mémoire ou 4 cœurs donnent intermédiaire', () => {
  assert.equal(deviceTier({ memory: 4, cores: 8 }), 'modest');
  assert.equal(deviceTier({ cores: 4 }), 'modest');
});

test('les GPU Mali, Adreno et Intel HD ou UHD sont intermédiaires', () => {
  assert.equal(deviceTier({ gpu: 'Mali-G76 MC4', cores: 8, memory: 8 }), 'modest');
  assert.equal(deviceTier({ gpu: 'Adreno (TM) 650', cores: 8, memory: 8 }), 'modest');
  assert.equal(deviceTier({ gpu: 'Intel(R) UHD Graphics 620', cores: 8, memory: 8 }), 'modest');
});

test('les valeurs par défaut donnent intermédiaire car cores vaut 4', () => {
  assert.equal(deviceTier(), 'modest');
});

test('un Apple M1 avec 8 cœurs et 16 Go est capable', () => {
  assert.equal(deviceTier({ gpu: 'Apple M1', cores: 8, memory: 16 }), 'capable');
});

test('un GPU NVIDIA ou Radeon récent est capable', () => {
  assert.equal(deviceTier({ gpu: 'NVIDIA GeForce RTX 3060', cores: 12, memory: 16, maxTextureSize: 32768 }), 'capable');
  assert.equal(deviceTier({ gpu: 'AMD Radeon RX 6700 XT', cores: 16, memory: 32 }), 'capable');
});

test('le tv l\'emporte sur un bon GPU', () => {
  assert.equal(deviceTier({ tv: true, gpu: 'NVIDIA GeForce RTX 3060', cores: 16, memory: 32 }), 'weak');
});
