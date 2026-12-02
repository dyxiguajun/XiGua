<template>
  <div class="profile">
    <img :src="avatar" alt="" width="384" height="384" />
    <div class="identity">
      <h1>{{ profile.name }}</h1>
      <div class="profile-details">
        <p>{{ profile.description }}</p>
        <SocialLinks />
      </div>
    </div>
  </div>
</template>

<script setup>
import profile from "@/assets/profile.json";
import avatar from "../../../static/assets/xigua-portrait.webp";
import SocialLinks from "./SocialLinks.vue";
</script>

<style scoped>
.profile {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: clamp(0.7rem, 2vw, 1rem);
}

img {
  flex: 0 0 auto;
  width: clamp(3rem, 6vw, 4.5rem);
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
  border: 2px solid #fffc;
  border-radius: 50%;
  box-shadow: 0 4px 16px #0005;
}

.identity h1 {
  font-family: Pacifico, cursive;
  font-size: clamp(1.9rem, 4.5vw, 3.2rem);
  font-weight: 400;
  line-height: 1.2;
}

.identity p {
  margin-top: 0.28rem;
  font-size: 0.9rem;
  line-height: 1.4;
}

@media (min-width: 651px) {
  .profile-details {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }
}
</style>
