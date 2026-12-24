// PROTOTYPE (#4427)
import '../../app/src/lib/styles/app.css';
import { mount } from 'svelte';
import Prototype from './Prototype.svelte';

mount(Prototype, { target: document.querySelector('#app')! });
