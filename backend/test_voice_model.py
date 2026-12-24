import unittest

from onnx import TensorProto, checker, helper

from voice_model import DURATION_OUTPUT, expose_durations


class VoiceModel(unittest.TestCase):
    def test_prepared_graph_exposes_existing_durations_once(self):
        tokens = helper.make_tensor_value_info("tokens", TensorProto.INT64, [None])
        waveform = helper.make_tensor_value_info("waveform", TensorProto.INT64, [None])
        graph = helper.make_graph(
            [
                helper.make_node("Identity", ["tokens"], [DURATION_OUTPUT]),
                helper.make_node("Identity", [DURATION_OUTPUT], ["waveform"]),
            ],
            "voice graph fixture",
            [tokens],
            [waveform],
        )
        model = helper.make_model(graph)
        expose_durations(model)
        expose_durations(model)
        checker.check_model(model)
        self.assertEqual([out.name for out in model.graph.output], ["waveform", DURATION_OUTPUT])

    def test_model_without_duration_node_is_rejected(self):
        graph = helper.make_graph([], "wrong voice graph", [], [])
        with self.assertRaisesRegex(ValueError, "duration"):
            expose_durations(helper.make_model(graph))
