import { pipeline } from '@huggingface/transformers';

async function test() {
  console.log('Loading model...');
  const segmenter = await pipeline('image-segmentation', 'Xenova/segformer_b2_clothes');
  console.log('Model loaded.');
  
  // Use a dummy image URL or any available image
  const imgUrl = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/deepfashion.jpg';
  console.log('Segmenting...');
  const result = await segmenter(imgUrl);
  console.log(result.map((r: any) => r.label));
}

test().catch(console.error);
