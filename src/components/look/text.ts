/** Verhindert den Umbruch mitten in „K.-o.-System“ (Wortverbinder nach jedem Bindestrich). */
export const ohneUmbruch = (text: string): string => text.split("K.-o.-System").join("K.-⁠o.-⁠System");
