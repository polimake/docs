import {expect, test} from 'vitest';
import {conLoDelFichero, partirLasPropiedades, seConserva} from '../conservar';

// Editar un `.md` de la biblioteca (#651) no reescribe lo que no se ha tocado.
const ORIGINAL = ['Intro a mano,', 'en dos líneas.', '', '', '* uno', '* dos', '* tres', '', '|a|b|', '|-|-|', '|1|2|', '', '```', '- código', '', '# no es título', '```', '## Fin', 'último'].join('\n');
const ALABRIR = ['Intro a mano,', 'en dos líneas.', '', '- uno', '- dos', '- tres', '', '| a | b |', '| - | - |', '| 1 | 2 |', '', '```', '- código', '', '# no es título', '```', '', '## Fin', '', 'último', ''].join('\n');

test('sin cambios, el fichero sale letra por letra', () => {
	expect(conLoDelFichero(ORIGINAL, ALABRIR, ALABRIR)).toBe(ORIGINAL);
});

test('lo que cambia es lo único que se escribe, con su viñeta', () => {
	expect(conLoDelFichero(ORIGINAL, ALABRIR, ALABRIR.replace('- dos', '- dos y **medio**'))).toBe(ORIGINAL.replace('* dos', '* dos y **medio**'));
	expect(conLoDelFichero(ORIGINAL, ALABRIR, ALABRIR.replace('## Fin', '## Final'))).toBe(ORIGINAL.replace('## Fin\núltimo', '\n## Final\n\núltimo'));
});

test('añadir y quitar, al principio, en medio y al final', () => {
	const con = (ahora: string) => conLoDelFichero(ORIGINAL, ALABRIR, ahora);
	expect(con(`Nuevo\n\n${ALABRIR}`)).toBe(`Nuevo\n\n${ORIGINAL}`);
	expect(con(ALABRIR.replace('- dos\n', ''))).toBe(ORIGINAL.replace('* dos\n', ''));
	expect(con(`${ALABRIR}\nOtro\n`)).toBe(`${ORIGINAL}\n\nOtro\n`);
	expect(con('')).toBe('');
	expect(conLoDelFichero('', '', 'Primero\n')).toBe('Primero\n');
});

test('un párrafo de muchísimas líneas no se atasca al guardar', () => {
	const alAbrir = 'Una línea de texto corriente\n'.repeat(30_000);
	const antes = performance.now();
	expect(conLoDelFichero(alAbrir, alAbrir, `x${alAbrir}`)).toBe(`x${alAbrir}`);
	expect(performance.now() - antes).toBeLessThan(3000);
});

test('se sabe si el editor ha perdido algo', () => {
	expect(seConserva(ORIGINAL, ALABRIR)).toBe(true);
	expect(seConserva('1. a\n1. b', '1. a\n2. b\n')).toBe(true);
	expect(seConserva('**C:**C', '**C:**&#x43;')).toBe(true);
	expect(seConserva('uno <!-- nota --> dos', 'uno dos')).toBe(false);
	// Lo que hace de verdad con un comentario: las mismas letras, pero ya a la vista.
	expect(seConserva('uno <!-- nota --> dos', 'uno {/* nota */} dos')).toBe(false);
	expect(seConserva('uno<br>dos <https://a.es>', 'uno<br />dos <https://a.es>')).toBe(true);
});

test('las propiedades del principio van aparte; una raya suelta no lo es', () => {
	expect(partirLasPropiedades('---\ntitle: A\ntags: [x]\n---\n\nHola')).toEqual({propiedades: '---\ntitle: A\ntags: [x]\n---\n\n', resto: 'Hola'});
	expect(partirLasPropiedades('---\nHola\n\n---\nadiós').propiedades).toBe('');
	expect(partirLasPropiedades('Hola').propiedades).toBe('');
});
