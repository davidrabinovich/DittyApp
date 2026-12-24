"""Prepare the existing Kokoro graph for a runtime without Python graph editing."""

import argparse
from pathlib import Path

import onnx
from onnx import TensorProto, helper

DURATION_OUTPUT = "/encoder/Gather_output_0"


def expose_durations(model):
    """Expose the token durations already computed by the pinned model."""
    if not any(DURATION_OUTPUT in node.output for node in model.graph.node):
        raise ValueError("The voice graph does not have the expected token duration output.")
    if not any(output.name == DURATION_OUTPUT for output in model.graph.output):
        model.graph.output.append(
            helper.make_tensor_value_info(DURATION_OUTPUT, TensorProto.INT64, [None])
        )
    return model


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Existing Kokoro ONNX model")
    parser.add_argument("destination", type=Path, help="Path for the prepared ONNX model")
    args = parser.parse_args()
    if args.source.resolve() == args.destination.resolve():
        parser.error("Choose a different destination to preserve the source model.")
    onnx.save(expose_durations(onnx.load(args.source)), args.destination)


if __name__ == "__main__":
    main()
